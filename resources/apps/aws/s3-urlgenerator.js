doc
    .description("Build path-style S3 request URL from an aws-services { operationName, body } envelope.")
    .inSchema(
        {
            type: "object",
            required: ["operationName", "body"],
            properties: {
                operationName: {
                    type: "string",
                    enum: ["GetObject", "PutObject", "DeleteObject", "ListObjectsV2"]
                },
                body: {
                    type: "object"
                }
            }
        }
    )
    .dataSchema(
        {
            type: "object",
            required: ["hostId"],
            properties: {
                hostId: {
                    type: "string"
                }
            }
        }
    )
    .run(() => {
        const awsEncode = (value) =>
            encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

        const input = JSON.parse(context.getBody());
        const operationName = input.operationName;
        const body = input.body;
        const bucket = body.Bucket;

        if (!bucket) {
            throw "S3 request body.Bucket is required";
        }

        let uri;
        let queryString = "";

        if (operationName === "ListObjectsV2") {
            uri = "/" + awsEncode(String(bucket));
            const params = ["list-type=2"];
            if (body.Prefix != null && body.Prefix !== "") {
                params.push("prefix=" + awsEncode(body.Prefix));
            }
            if (body.ContinuationToken != null && body.ContinuationToken !== "") {
                params.push("continuation-token=" + awsEncode(body.ContinuationToken));
            }
            if (body.MaxKeys != null && body.MaxKeys !== "") {
                params.push("max-keys=" + awsEncode(body.MaxKeys));
            }
            queryString = params.join("&");
        } else {
            if (body.Key == null || body.Key === "") {
                throw "S3 request body.Key is required for " + operationName;
            }
            // Keep key slash segments as path separators (path-style object URL).
            // Encode each segment so Athena-style keys (year=2026) are not misparsed as query syntax.
            const keyPath = String(body.Key)
                .replace(/^\/+/, "")
                .split("/")
                .map((seg) => awsEncode(seg))
                .join("/");
            uri = "/" + awsEncode(String(bucket)) + "/" + keyPath;
        }

        const pathWithQuery = queryString ? uri + "?" + queryString : uri;
        context.setUrl(context.getData("hostId"), pathWithQuery);
        context.setProperty("uri", uri);
        context.setProperty("queryString", queryString);
        context.setProperty("s3_operation", operationName);
    });
