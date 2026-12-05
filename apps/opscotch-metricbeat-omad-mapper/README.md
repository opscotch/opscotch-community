# Metricbeat → OMAD mapper (`opscotch-metricbeat-omad-mapper`)

Community app. Maps Elastic Metricbeat documents (via `opscotch-elasticbeat-receiver` fan-out) into observation batches with bootstrap interest rules and optional `metadata.omad` annotations.


## Pipeline

```
Metricbeat (system module)
  → elasticbeat-receiver  (ES bulk facade + fan-out)
    → metricbeat-omad-mapper / receive-beat-event
      → metric-store / receive-metrics
```

## Install guide

### Prerequisites

| Piece | Role |
| --- | --- |
| Opscotch agent (dev image for unpackaged workflows) | Hosts deployments |
| `opscotch-elasticbeat-receiver` | Elasticsearch-compatible `/_bulk` + async fan-out |
| `metric-store` | Durable observation store (`receive-metrics`) |
| Metricbeat on the host | Collects system metrics and POSTs bulk to the receiver |

On-prem stack overview: OMAD on-prem bootstrap docs.

### 1. Wire bootstrap (cross-deploy + interest)

The mapper needs:

1. **Receive** from the receiver (`allowDeploymentAccess` `beats-receive` ← `elasticbeat-receiver`)
2. **Call** metric-store (`storeAccessId` / `storeStepId`, default `metric-store-worker` / `receive-metrics`)
3. **Interest rules** in bootstrap `data.interest` (what Beat fields become OMAD observations)

Receiver needs a matching **call** permit and fan-out target:

```json
{
  "fanoutTargets": [
    {
      "deploymentAccessId": "metricbeat-omad-mapper",
      "stepId": "receive-beat-event"
    }
  ]
}
```

```json
{
  "allowDeploymentAccess": [
    {
      "id": "metricbeat-omad-mapper",
      "deploymentId": "metricbeat-omad-mapper",
      "access": "call"
    }
  ]
}
```

Starter mapper bootstrap: [`bootstrap.json`](./bootstrap.json).  
Full on-prem stack (receiver + mapper + metric-store already linked): OMAD on-prem bootstrap.

### 2. Start the on-prem agent

Preferred (unpackaged / live-edit):

```bash
# sibling checkouts: opscotch-apps-source and opscotch-community
./omad/ops/docker-onprem-dev.sh up
./omad/ops/docker-onprem-dev.sh status
```

This boots `bootstrap.onprem.json` with host networking. Beats facade listens on **`127.0.0.1:9200`**.

Native / packaged:

```bash
opscotch-runtime --accept-legal=yes omad/ops/bootstrap.onprem.json
```

Ensure `RESOURCE_DIR` includes:

- `apps/opscotch-metricbeat-omad-mapper/resources`
- `resources/apps/opscotch-metricbeat-omad-mapper` (includes vendored `libs/bootstrap-data.js`)
- `opscotch-elasticbeat-receiver/resources`
- metric-store (+ community) resources as in [`docker-onprem-dev.sh`](../ops/docker-onprem-dev.sh)

### 3. Install and point Metricbeat

Install Metricbeat on the host (Elastic package / distro package). Point it at the receiver and disable template/ILM (facade stubs those probes):

```yaml
metricbeat.modules:
  - module: system
    period: 30s
    metricsets: [cpu, memory, filesystem, network]
    # Optional: limit filesystem / network cardinality
    # filesystems:
    #   - /|/var|/home
    # interfaces:
    #   - eth0|ens*

output.elasticsearch:
  hosts: ["http://127.0.0.1:9200"]
  # Receiver parses NDJSON; disable client gzip (default compresses /_bulk).
  compression_level: 0

setup.template.enabled: false
setup.ilm.enabled: false
```

Start Metricbeat (systemd / `metricbeat -e`). The receiver has **no auth in v1** — bind Beats and the facade to loopback / private NIC only.

### 4. Verify

**Receiver is up**

```bash
curl -sS http://127.0.0.1:9200/ | head
```

**Interest dry-run (no store write)** — call the mapper `explain` step with a Beat doc body:

```json
{
  "operation": "explain",
  "doc": { "...": "paste a Metricbeat document" }
}
```

Expect `hits[]` / `observations[]` for matching interest rules.

**End-to-end via bulk** (optional synthetic doc):

```bash
printf '%s\n' \
  '{"index":{"_index":"metricbeat-8.11.0"}}' \
  '{"@timestamp":"2026-12-05T04:00:00.000Z","host":{"name":"web-1"},"event":{"module":"system","dataset":"system.cpu"},"metricset":{"name":"cpu"},"system":{"cpu":{"total":{"norm":{"pct":0.412}}}},"agent":{"type":"metricbeat"}}' \
| curl -sS -H 'Content-Type: application/x-ndjson' \
    --data-binary @- http://127.0.0.1:9200/_bulk
```

Then check:

- Agent metrics: `metricbeat_omad_mapper.accepted` / `.rejected` (and `.receive.*` / `.map.*` / `.forward.*`)
- Receiver: `elasticbeat_receiver.fanout.attempts`
- metric-store work dir: `omad/metric-store/work/` for new fragments

Unmatched Beat docs are dropped when `dropUnmatched` is `true` (default) and count toward `.rejected`.

### 5. Customize

| Change | Where |
| --- | --- |
| Which metrics to keep | Mapper bootstrap `data.interest[]` |
| Detector intent annotations | `interest[].omad` + `profiles` |
| Host identity | `deploymentIdFrom` / `defaultDeploymentId` |
| Store target | `storeAccessId` / `storeStepId` |
| Fan-out destination | Receiver `data.fanoutTargets` |

After bootstrap `data` edits, restart the agent if hot-reload does not pick them up (`./omad/ops/docker-onprem-dev.sh up`).

## Bootstrap `data`

| Field | Role |
| --- | --- |
| `interest[]` | Match / extract / annotate rules |
| `profiles` | Named threshold defaults copied onto `metadata.omad.profileDefaults` |
| `dropUnmatched` | Default `true` — unmatched Beat docs produce no observations |
| `deploymentIdFrom` | Dotted path on the Beat doc (default `host.name`) |
| `defaultDeploymentId` | Fallback when path missing |
| `timestampFrom` | Default `@timestamp` |
| `storeAccessId` / `storeStepId` | Cross-deploy target (default metric-store `receive-metrics`) |

### Interest rule

```json
{
  "id": "system.cpu.util",
  "match": { "event.module": "system", "event.dataset": "system.cpu" },
  "valueFrom": "system.cpu.total.norm.pct",
  "scale": 100,
  "metricName": "cpu.utilisation",
  "metadataFrom": { "host": "host.name" },
  "omad": {
    "profile": "host-gauge-high",
    "enabledDetectors": ["MEAN_HIGH", "LEVEL_SHIFT_UP", "TREND_UP", "MISSING"],
    "policyVersion": "host-v1"
  }
}
```

`metricName` supports `${dotted.path}` templates (in bootstrap JSON write `$${dotted.path}` so agent env-substitution leaves a single `$`) (required for mount/NIC cardinality — metric-store `series_id` only hashes `metricName` + `deploymentId|ori|ov|configId`).

Annotations are stamped on each observation as **`metadata.omad`** (v1: durable intent/audit; detection still uses global coordinate-detection policy).

## Steps

| Step | Purpose |
| --- | --- |
| `receive-beat-event` | Fan-out receive → map → forward |
| `map-beat-event` | Pure map; also `{ "operation": "explain", "doc": {…} }` |
| `forward-observations` | Send batch to metric-store |
| `explain` | Operator dry-run wrapper |

### Schemas & metrics

- **Beat inbound** (`receive-beat-event` / `map-beat-event` `inSchema`): properties document what we code to, but **no `required`** — Beat/fan-out contents are not guaranteed, so we do not schema-reject them. Missing/invalid fields are handled in-run with accepted/rejected metrics.
- **OMAD-internal** (`forward-observations` `inSchema`, all `outSchema` / `dataSchema` contracts): strict — known map→forward→store shapes and bootstrap `interest` rules.
- Emit `metricbeat_omad_mapper.accepted` / `.rejected` (plus `.map|forward|receive.*` and reason suffixes).

## Tests

```bash
npx vitest run --config public-apps/opscotch-local-development-mcp/vitest.resource-testkit.config.ts \
  apps/opscotch-metricbeat-omad-mapper/unit-tests
```

(Or the repo’s usual resource-testkit include of `**/unit-tests/**/*.test.ts`.)

## Non-goals

- Bulk NDJSON parsing (receiver)
- Per-series detector selection in OMAD (follow-up / #506 v2)
- Filebeat log→metric mapping
