# OMAD metrics exposer (`opscotch-omad-metrics-exposer`)

Public community app. Exposes the latest stored sample for each on-prem OMAD metric series as Prometheus text so `omad-ui` can poll it.

The Metrics Store WebSocket connector is the AWS stream. On-prem `metric-store` accepts `POST /metric-store/v1/receive` and writes Parquet day fragments. This app is the read side for a browser poll. It does not scrape Prometheus, write metrics, or read anomalies.

## Endpoint

`GET /_metrics`

`omad-ui` polling appends `/_metrics` to the service URL and sends `Accept: text/plain; version=0.0.4`.

Response:

- `Content-Type: text/plain; version=0.0.4; charset=utf-8`
- one sample per stored `series_id`
- metric name is the stored name, unchanged
- value is the stored value
- timestamp is the stored timestamp in milliseconds
- labels are stored metadata entries whose names match `[a-zA-Z_][a-zA-Z0-9_]*` and whose values are strings, finite numbers, or booleans, plus `series_id`

Example:

```text
cpu.utilisation{deploymentId="onprem",host="web-1",series_id="…"} 12.5 1700000100000
```

### Name contract

OMAD stores names such as `cpu.utilisation`. Charts join a polled sample to an anomaly when the metric name matches and identity labels `deploymentId`, `ori`, `ov`, and `configId` agree. The exposer emits the stored name. `omad-ui` polling accepts `.` and `-` in metric names so that join still matches. A stored name is never rewritten to a Prometheus name the chart cannot join.

Nested metadata, including `omad` annotations, and metadata keys the label parser cannot read are omitted from labels. Identity keys used by the chart join are valid label names and are emitted when present.

### Empty store

An empty store returns HTTP 200 and this body, with no samples:

```text
# omad metric store has no samples
```

The current `omad-ui` poller rejects a payload with no samples (`The metrics endpoint returned no metric samples.`). Polling an empty store therefore surfaces that poller error until at least one sample has been stored.

### Bind address and CORS

On-prem OMAD service ports bind to `127.0.0.1`. A browser on another machine cannot poll those ports.

This app's example bootstrap binds `0.0.0.0:8795` so a browser can reach `GET /_metrics`. Responses include:

- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Methods: GET, OPTIONS`
- `Access-Control-Allow-Headers: Accept`

`OPTIONS` is answered for preflight. The endpoint has no authentication. Keep the port on a network the UI users can reach, and do not publish it beyond that. Set `bindAddress` back to `127.0.0.1` when the browser runs on the OMAD host.

Point `omad-ui` polling at `http://<omad-host>:8795`.

## Read path

The exposer is read-only:

1. `LIST` Parquet keys under the metric-store work directory (`metrics/year=YYYY/month=MM/day=DD/`).
2. Call metric-store `list-window` (`listWindow`) with those keys and the day range they cover.
3. Read each matching fragment.
4. Call metric-store `decode-fragment` (`decodeFragment`).
5. Keep the latest timestamp for each `series_id`. An equal timestamp keeps the later row in fragment order.

File access is `READ` and `LIST` only. The app does not call `receive-metrics`, merge, or detection.

`metric-store` must allow the exposer to call `list-window` and `decode-fragment`. Those steps are receive-only for deployment id `omad-metrics-exposer`.

## Install

Unpackaged workflows need the `3.1.8-dev` agent. Packaged runs use the `3.1.8` agent.

`RESOURCE_DIR` must include community `resources` so `/apps/opscotch-omad-metrics-exposer/expose-metrics.js` and `/httpserver/*` resolve.

Metric-store deployment, in addition to its writer grants:

```json
{
  "allowDeploymentAccess": [
    { "id": "metric-store-read", "deploymentId": "omad-metrics-exposer", "access": "receive" },
    { "id": "receive-metrics", "access": "receive", "anyDeployment": true }
  ]
}
```

List `metric-store-read` before the `anyDeployment` receive grant. The agent matches the first receive grant that allows the caller.

Exposer deployment: see [`bootstrap.json`](./bootstrap.json). `directoryOrFile` must be the same work directory `metric-store` writes.

On-prem host wiring lives in `opscotch-apps-source` `omad/ops/bootstrap.onprem.json`.

Packaging metadata: `opscotch-apps-source` `public-apps/opscotch-omad-metrics-exposer/config.json`, with `workflowFile` `opscotch-community/apps/opscotch-omad-metrics-exposer/workflow.json` and `communityTag` `3.1.8`.

## Tests

```bash
cd unit-tests
npm test -- apps/opscotch-omad-metrics-exposer
```

The unit tests cover a decoded fragment rendered for the polling parser, latest-sample selection, a dotted stored name, the empty-store body, and the absence of writes.
