# http-file-sync

Download a remote zip onto a local file path. One consumer is an Opscotch
deployment that serves that same zip through `httpFile` and
`serveFromPackagedAsset`.

`runOnce` pulls the zip at startup. A timer retries or refreshes every five
minutes. The download step GETs a bootstrap host id and path, reads the bytes
with `getStream().readAll()`, checks SHA-256, optionally verifies an Ed25519
author signature, writes a temp file, and moves it onto the served zip path
with overwrite. A failed hash, signature, or download keeps the previous zip.

## Redirects

The Opscotch workflow HTTP client does not follow redirects. This app follows
`300`, `301`, `302`, `303`, `305`, `307`, and `308` when the response includes
a `Location` header. `304` and `306` stay download failures.

A relative `Location` is fetched with the current bootstrap host id. An
absolute `Location` must match a `data.redirectHosts` URL base, which maps
that base to a bootstrap host id. The longest matching base wins. An unmapped
`Location` fails the download and keeps the previous zip.

`data.maxHops` is the maximum number of `Location` follows. Each mapped GET
counts as one hop. Allow-list every redirect path and every mapped host.

The optional signature sidecar uses the same redirect rules.

## First boot

If the zip is still missing, the sync deployment downloads it. If that download
fails, the file stays missing. A consumer such as an `httpFile` step then
returns `404` until a later successful pull.

## Content-Type

The zip host must send a binary `Content-Type` such as `application/zip` or
`application/octet-stream`. On 3.1.8 a missing type, or a text type, puts the
response on the string body and `getStream()` is null. This app rejects that
response and leaves the previous zip in place.

## Integrity

Bootstrap `data.expectedSha256` is required. The digest is
`context.bytes().sha256(...)`, then `binaryToHex(...)`.

Author verification is optional. Set `data.authorPublicKeyId` to a bootstrap
`sign` public key id, or set `data.authorPublicKeyHex` to the 32-byte public
key, and supply the signature in one of:

- `data.signatureHex`
- `data.signatureHeader`, read from the zip response
- `data.signaturePath`, a sidecar GET on the same host

When an author public key is set, a missing or invalid signature rejects the
download.

## Bootstrap

A reader of the zip only needs `READ` on the file. This sync deployment needs
`READ`, `LIST`, `WRITE`, and `DELETE` on the directory that holds the zip, so
it can write the temp file and replace the local zip.

```json
{
  "data": {
    "hostId": "ui-dist",
    "path": "/ui.zip",
    "expectedSha256": "REPLACE_WITH_SHA256",
    "fileAccessId": "ui-zip-dir",
    "zipFileName": "ui.zip",
    "tempFileName": "ui.zip.part",
    "maxHops": "5",
    "redirectHosts": {
      "https://cdn.example.invalid": "ui-cdn"
    }
  },
  "allowExternalHostAccess": [
    {
      "id": "ui-dist",
      "host": "https://files.example.invalid",
      "allowList": [{ "method": "GET", "uriPattern": "/ui\\.zip" }]
    },
    {
      "id": "ui-cdn",
      "host": "https://cdn.example.invalid",
      "allowList": [{ "method": "GET", "uriPattern": "/ui\\.zip" }]
    }
  ],
  "allowFileAccess": [
    {
      "id": "ui-zip-dir",
      "directoryOrFile": "./ui",
      "READ": true,
      "LIST": true,
      "WRITE": true,
      "DELETE": true
    }
  ]
}
```

A reader such as `httpFile` can point `allowFileAccess.directoryOrFile` at
`./ui/ui.zip`. `httpFile` opens the zip on each request, so a replaced zip is
served without an agent restart.

## Metrics

| Metric | Meaning |
| --- | --- |
| `http_file_sync.installed` | Hash and optional signature passed, zip replaced |
| `http_file_sync.unchanged` | Local zip already matched the expected hash |
| `http_file_sync.rejected` | Hash, signature, stream, or sidecar check failed |
| `http_file_sync.errors` | Local check or remote GET failed |

## Tests

Resource unit tests live under `unit-tests/apps/http-file-sync`.

Workflow integration tests live under `tests/apps/http-file-sync`. They keep
the production workflow and add a fixture HTTP origin plus an `httpFile`
server that reads the installed zip. The fixture serves zip bytes with `setStream()` and
`Content-Type: application/zip`. Mock `returnThisFile` is not used, because the
test runner UTF-8-decodes that file body.

These tests need `OPSCOTCH_COMMUNITY_ROOT` on the agent, matching the other
file-backed community tests.
