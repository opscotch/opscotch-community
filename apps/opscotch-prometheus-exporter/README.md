# Prometheus exporter (`opscotch-prometheus-exporter`)

Public community app. Serves Prometheus text exposition at `GET /_metrics`.

The app does not collect metrics and does not know where samples are stored. On each request it calls a configured sample source and renders the samples that source returns.

## Endpoint

`GET /_metrics`

A poller requests `/_metrics` with `Accept: text/plain; version=0.0.4`.

Response:

- `Content-Type: text/plain; version=0.0.4; charset=utf-8`
- one line per sample returned by the source
- optional timestamp, passed through in milliseconds when the source provides `timestampMs`

Example source sample:

```json
{
  "name": "queue_depth",
  "value": 4.5,
  "timestampMs": 1700000100000,
  "labels": { "queue": "jobs" }
}
```

Rendered line:

```text
queue_depth{queue="jobs"} 4.5 1700000100000
```

### Names and labels

The default metric-name pattern is the Prometheus syntax `[a-zA-Z_:][a-zA-Z0-9_:]*`. Set bootstrap `data.metricNamePattern` when a source uses a wider name syntax. The exporter emits the source name unchanged. It does not rewrite a name.

Label names must match `[a-zA-Z_][a-zA-Z0-9_]*`. Label values are strings. A sample the renderer cannot emit fails the request.

### Empty source

When the source returns no samples, the response is HTTP 200 and this body:

```text
# no samples
```

A poller that requires at least one sample rejects that body.

### Bind address and CORS

The example bootstrap binds `127.0.0.1:9101`. Set `bindAddress` to `0.0.0.0` when a browser on another machine must poll the endpoint.

Responses include:

- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Methods: GET, OPTIONS`
- `Access-Control-Allow-Headers: Accept`

`OPTIONS` is answered for preflight. The endpoint has no authentication.

## Sample source

The source is another deployment. The exporter calls `sourceAccessId` / `sourceStepId` with `{ "operation": "samples" }`. The source returns:

```json
{
  "ok": true,
  "samples": []
}
```

Each sample has `name`, `value`, optional `timestampMs`, and optional `labels`.

`RESOURCE_DIR` must include community `resources` so `/apps/opscotch-prometheus-exporter/expose-metrics.js` and `/httpserver/*` resolve.

Unpackaged workflows need the `3.1.8-dev` agent. Packaged runs use the `3.1.8` agent.

Packaging metadata: `opscotch-apps-source` `public-apps/opscotch-prometheus-exporter/config.json`, with `workflowFile` `opscotch-community/apps/opscotch-prometheus-exporter/workflow.json` and `communityTag` `3.1.8`.

## Tests

```bash
cd unit-tests
npm test -- apps/opscotch-prometheus-exporter
```
