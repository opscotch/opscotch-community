# http-app-proxy

Public HTTP fan-out proxy for Opscotch apps whose HTTP receivers are internal.

The proxy binds one HTTP port. Each request path is matched against bootstrap
`data.routes`. A matching prefix is forwarded in-process to the configured
backend deployment. Backend apps set `allowHttpServerAccess[].inProcOnly` so
they do not bind their own ports. Unmatched paths are sent in-process to the
proxy's own `unmatched` receiver, which returns `404`.

## Request mapping

| Public request | Backend |
| --- | --- |
| `GET /_proxy/health` | Answered by the proxy |
| `GET /alpha/hello?x=1` | `GET /hello?x=1` on host `alpha` |
| `POST /beta/submit` | `POST /submit` on host `beta` |
| unmatched path | `404` `{ "error": "no route", "path": "..." }` |
| backend unreachable | `502` `{ "error": "backend unavailable" }` |

Longest prefix wins. `stripPrefix` defaults to `true`. Set it to `false` when
the backend already owns the public path.

Each backend keeps its own HTTP paths, methods, authentication, and status
codes. The proxy copies the backend status, body, and `content-type` back to
the client.

## Bootstrap

`bootstrap.json` is a runnable example with two internal backends:

- `http-app-proxy` listens on `127.0.0.1:18080` and serves `unmatched` with `inProcOnly: true`
- `http-app-proxy-alpha` serves `internal` with `inProcOnly: true`
- `http-app-proxy-beta` serves `internal` with `inProcOnly: true`

Give backend deployments a lower `startupPriority` than the proxy. Adding a
backend is a bootstrap change and needs an agent restart.

Unpackaged runs need `RESOURCE_DIR` to include community `resources`. The proxy
resources share `headerValues` through `@opscotch-include`.

Each backend needs:

```json
{
  "id": "internal",
  "inProcOnly": true
}
```

The proxy needs an `inProc` host for unmatched paths:

```json
{
  "id": "unmatched",
  "transport": "inProc",
  "inProcServerId": "unmatched"
}
```

and one `inProc` host per backend:

```json
{
  "id": "alpha",
  "transport": "inProc",
  "inProcServerId": "internal",
  "inProcDeploymentId": "http-app-proxy-alpha"
}
```

and a matching route:

```json
{
  "prefix": "/alpha",
  "hostId": "alpha",
  "stripPrefix": true
}
```

## Limits

The first version forwards text request bodies from the HTTP trigger wrapper.
Binary and multipart proxying is out of scope. TLS stays outside this app.

## Tests

Resource unit tests live under `unit-tests/apps/http-app-proxy`.

The workflow integration test is `tests/apps/http-app-proxy/proxy.test.json`.
The test runner loads one deployment, so that harness workflow hosts the proxy,
the unmatched receiver, and two in-process backends together. The test bootstrap
gives those servers ports because the runner rewrites every
`allowHttpServerAccess` port. Production backends and the unmatched receiver
still use `inProcOnly: true`.
