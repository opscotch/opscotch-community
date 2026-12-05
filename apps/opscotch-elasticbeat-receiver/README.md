# Opscotch Elasticbeat Elasticsearch Receiver

Minimal Elasticsearch-compatible HTTP facade for Elastic Beats (Filebeat, Metricbeat, and similar). Beats send metrics and logs via the Elasticsearch bulk API; this app acknowledges them and asynchronously fans each document out to other Opscotch apps over `deploymentAccess`.

## What it exposes

| Request | Behavior |
| --- | --- |
| `GET /` | Cluster / version info (from bootstrap `data.es`) |
| `POST` / `PUT` `/_bulk` | Parse NDJSON, return successful bulk items, async fan-out |
| Common Beats probes (`/_xpack`, `/_license`, `/_cluster/health`, templates, ILM, index HEAD/PUT) | Stub acknowledged / empty / green responses |
| Anything else | `200` + `{}` so Beats keep shipping |

Auth is not validated in v1. Restrict access with bind address, network policy, or a reverse proxy.

## Layout

- App: `apps/opscotch-elasticbeat-receiver/`
- Resources: `resources/apps/opscotch-elasticbeat-receiver/`
- Unit tests: `unit-tests/apps/opscotch-elasticbeat-receiver/`

- `bootstrap.json` — example receiver + sample sink deployments
- `workflow.json` — ES HTTP facade and handlers
- `sample-sink.workflow.json` — local verification receiver
- `resources/` — router, cluster-info, bulk-ingest, stub-ok, sample-sink

## Bootstrap data

```json
{
  "debug_log": false,
  "es": {
    "clusterName": "opscotch-beats",
    "nodeName": "opscotch-elasticbeat-receiver",
    "version": "8.11.0",
    "clusterUuid": "opscotch-elasticbeat-receiver"
  },
  "fanoutTargets": [
    {
      "deploymentAccessId": "sample-sink",
      "stepId": "receive-beat-event"
    }
  ]
}
```

Add a bootstrap `allowDeploymentAccess` entry with `access: "call"` for each `deploymentAccessId` you list in `fanoutTargets`. Downstream apps need a matching `access: "receive"` permit and a step that accepts the envelope.

### Fan-out envelope

```json
{
  "source": "elasticbeat-receiver",
  "receivedAt": 1710000000000,
  "index": "filebeat-8.11.0",
  "opType": "index",
  "id": "optional-id",
  "doc": {},
  "rawAction": {}
}
```

Bulk responses always report success for parseable action/doc pairs so Beats do not retry-storm. Fan-out failures are not reflected in the Elasticsearch bulk ACK.

## Metrics

The receiver emits best-effort metrics through the agent metric pipeline. Metric
emission does not change request handling if the configured metric output is
unavailable.

| Metric | Meaning |
| --- | --- |
| `elasticbeat_receiver.http.requests.<METHOD>` | HTTP requests received by method |
| `elasticbeat_receiver.http.responses.<STATUS>` | HTTP responses returned by status |
| `elasticbeat_receiver.http.errors` | HTTP responses with status 500 or higher |
| `elasticbeat_receiver.bulk.requests` | Bulk requests accepted for parsing |
| `elasticbeat_receiver.bulk.documents.<OPERATION>` | Parseable bulk actions by operation |
| `elasticbeat_receiver.fanout.attempts` | Asynchronous fan-out calls attempted |
| `elasticbeat_receiver.fanout.errors` | Fan-out calls that failed synchronously |

## Beats configuration

Point Beats at this listener and disable template/ILM setup for v1:

```yaml
output.elasticsearch:
  hosts: ["http://127.0.0.1:9200"]
setup.template.enabled: false
setup.ilm.enabled: false
```

## Run locally

Mount this directory as `/config`, mount this app's `resources/` plus community resources (for `/httpserver/clear-headers.js`) on `RESOURCE_DIR`, then start the development agent:

```bash
docker run --rm \
  -p 9200:9200 \
  -v "$PWD/opscotch-elasticbeat-receiver:/config:ro" \
  -v "$PWD/opscotch-elasticbeat-receiver/resources:/resources1:ro" \
  -v "<community-repo>/resources:/resources2:ro" \
  -e RESOURCE_DIR=/resources1;/resources2 \
  -e BOOTSTRAP_FILE=/config/bootstrap.json \
  -e OPSCOTCH_ACCEPT_LEGAL=yes \
  ghcr.io/opscotch/opscotch-agent:latest-dev
```

### Curl smoke checks

```bash
curl -s http://127.0.0.1:9200/

curl -s -X POST http://127.0.0.1:9200/_bulk \
  -H 'Content-Type: application/x-ndjson' \
  --data-binary $'{"index":{"_index":"logs-test"}}\n{"message":"hello from beats"}\n'
```

With the example bootstrap, the sample sink logs each fan-out envelope when `debug_log` is true.

## Resource unit tests

```bash
cd opscotch-elasticbeat-receiver
npm install
npx vitest run
```

## Testrunner integration tests

Config: [`testrunner.config.json`](testrunner.config.json)

| Test | Covers |
| --- | --- |
| `tests/es-api-smoke.test.json` | `GET /` cluster info, `GET /_cluster/health` |
| `tests/bulk-fanout.test.json` | `POST /_bulk` success ACK + async same-slot fan-out log |
| `tests/stub-probes.test.json` | template PUT + license GET stubs |
| `tests/head-probe.test.json` | index `HEAD` probe with an empty response body |
| `tests/delete-probe.test.json` | ILM `DELETE` acknowledgement stub |

The test bootstrap binds `es-http` on `127.0.0.1:19200` and uses `${testDeploymentId}` same-slot `deploymentAccess` so fan-out stays in one test slot.

Example with the single-test harness (paths relative to this app directory; community resources required for `/httpserver/clear-headers.js`):

```bash
cd opscotch-elasticbeat-receiver
# Mount this directory and point the runner at tests/*.test.json using
# testrunner.config.json (app resources + community `resources/`).
```

## Out of scope (v1)

- Basic / API-key authentication
- Real ILM, templates, or searchable storage
- Sync downstream ACK / backpressure into bulk responses
