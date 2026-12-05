# Prometheus scraper (`prometheus-scraper`)

Generic Opscotch app that scrapes Prometheus/OpenMetrics exposition endpoints via bootstrap **host-ref**, parses samples, and asynchronously fans a neutral envelope to other apps ([#82](https://github.com/opscotch/opscotch-community/issues/82)).

OMAD-agnostic — pair with [`prometheus-omad-mapper`](https://github.com/opscotch/opscotch-apps-source/issues/511) for metric-store ingest.

## Flow

```
timer / scrape-now
  → scrape-tick (dispatch targets)
    → scrape-target (GET via host-ref)
      → parse exposition → fan-out envelope
```

## Hosts vs scrape config

| Where | What |
| --- | --- |
| `allowExternalHostAccess` | Base URL, TLS, auth headers (Bearer/Basic/custom) |
| `data.targets[]` | `id`, **`hostRef`**, `path` (default `/metrics`), `scrapeKind` |

Scrape calls `setUrl(hostRef, path)` — never embeds credentials in scrape config or fan-out.

## Fan-out envelope

```json
{
  "source": "prometheus-scraper",
  "receivedAt": 1733380000000,
  "targetId": "node-local",
  "hostRef": "prom-node",
  "path": "/metrics",
  "scrapeKind": "exposition",
  "samples": [
    {
      "name": "node_memory_MemAvailable_bytes",
      "labels": {},
      "value": 123.0,
      "timestampMs": 1733380000000
    }
  ]
}
```

Configure `data.fanoutTargets`: `{ deploymentAccessId, stepId }`.

## Bootstrap sketch

See [`bootstrap.json`](./bootstrap.json). Auth example:

```json
{
  "id": "prom-remote",
  "host": "https://prom.example:9090",
  "headers": {
    "Authorization": "Bearer REPLACE_ME"
  },
  "allowList": [{ "method": "GET", "uriPattern": "/metrics.*" }]
}
```

## Metrics

| Metric | Meaning |
| --- | --- |
| `prometheus_scraper.scrape.attempts` | HTTP scrapes started |
| `prometheus_scraper.scrape.success` | Parsed responses |
| `prometheus_scraper.scrape.errors` | HTTP failures |
| `prometheus_scraper.scrape.auth_errors` | 401/403 |
| `prometheus_scraper.scrape.samples` | Samples parsed |
| `prometheus_scraper.fanout.attempts` / `.errors` | Downstream fan-out |

## Non-goals (v1)

- PromQL `/api/v1/query` (`scrapeKind: query` later)
- OMAD interest / metric-store writes
- mTLS (unless host entry supports it later)
