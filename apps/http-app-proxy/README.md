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
codes. The proxy copies the backend status and body back to the client.
Header forwarding is controlled by bootstrap `data`.

## Headers

The proxy deployment `data` may list `allowedRequestHeaders` and
`allowedResponseHeaders` beside `routes`. Names are matched
case-insensitively, and every value of a multi-value header is kept.

Allowed request headers are copied from the public client onto the
in-process backend call. Allowed response headers are copied from the
backend response back to the public client. Headers that are not listed
are not forwarded.

These hop-by-hop headers stay on their own hop even if they are listed:
`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`,
`te`, `trailer`, `transfer-encoding`, `upgrade`, `host`, and
`content-length`.

When a list is omitted, the proxy keeps the previous `content-type`
behaviour: the backend `content-type` is returned to the client, and
other request headers are not forwarded. `content-type` still reaches
the client when the backend sets it, including when a response allowlist
is present. Unmatched `404` and backend-unavailable `502` responses stay
JSON from the proxy and do not copy backend headers.

```json
{
  "routes": [
    { "prefix": "/alpha", "hostId": "alpha", "stripPrefix": true }
  ],
  "allowedRequestHeaders": [
    "accept",
    "authorization",
    "content-type",
    "origin",
    "access-control-request-method",
    "access-control-request-headers"
  ],
  "allowedResponseHeaders": [
    "content-type",
    "cache-control",
    "location",
    "www-authenticate",
    "set-cookie",
    "access-control-allow-origin",
    "access-control-allow-methods",
    "access-control-allow-headers",
    "access-control-allow-private-network",
    "access-control-max-age"
  ]
}
```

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

The workflow integration tests are `tests/apps/http-app-proxy/proxy.test.json`,
`proxy-headers.test.json`, and `proxy-headers-omitted.test.json`.
The test runner loads one deployment, so that harness workflow hosts the proxy,
the unmatched receiver, and two in-process backends together. The test bootstrap
gives those servers ports because the runner rewrites every
`allowHttpServerAccess` port. Production backends and the unmatched receiver
still use `inProcOnly: true`.
