# opscotch AWS Services App

This opscotch app provides an easy to use interface to AWS services.

Simply provide the following environment variables
- AWS_ACCOUNT : the AWS account number
- AWS_REGION : the region to access services
- AWS_SESSION_NAME : a name for your application (defaults to opscotch)
- AWS_ROLE_ARN : the role ARN to assume
- AWS_ACCESS_KEY : the access key of the user that will assume the role
- AWS_SECRET_KEY : the secret that matches the access key

The provided bootstrap can be used as is, or customized.

## `s3-request`

Path-style S3 REST step for object storage through `opscotch-aws-services`.

Envelope (same shape as `dynamodb-request`):

```json
{ "operationName": "GetObject", "body": { "Bucket": "my-bucket", "Key": "path/to/object" } }
```

| operationName | body | notes |
| --- | --- | --- |
| `GetObject` | `{ Bucket, Key }` | returns object bytes/JSON; missing keys surface as `status_code=404` with `Code=NoSuchKey` |
| `PutObject` | `{ Bucket, Key, Body, ContentType, IfNoneMatch? }` | `IfNoneMatch: "*"` maps to conditional create (`412` / `PreconditionFailed` when present) |
| `DeleteObject` | `{ Bucket, Key }` | |
| `ListObjectsV2` | `{ Bucket, Prefix }` | returns `{ Contents: [{ Key }] }` |

Bootstrap host entry:

```json
{
  "id": "s3",
  "host": "https://s3.${AWS_REGION}.amazonaws.com",
  "data": {
    "host": "s3.${AWS_REGION}.amazonaws.com",
    "service": "s3"
  }
}
```


### Local / harness verification

- Unit tests cover URL building, payload headers (`x-amz-content-sha256`, `If-None-Match`), and response normalization.
- End-to-end against a real bucket: package/release `opscotch-aws-services`, configure the `s3` host above with working STS credentials, then call `s3-request` with the operations table.
- LocalStack: point the `s3` host at your LocalStack S3 endpoint (keep `service: "s3"`) and use the same envelope.
