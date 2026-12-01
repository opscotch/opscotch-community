doc
    .description("Build path-style S3 request URL from an aws-services { operationName, body } envelope.")
    .inSchema(
        {
            type: "object",
            required: ["operationName", "body"],
            properties: {
                operationName: {
                    type: "string"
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

        const input = JSON.parse(context.getBody() || "{}");
        const operationName = String(input.operationName || "");
        const body = input.body || {};
        const bucket = body.Bucket;

        if (!bucket) {
            throw "S3 request body.Bucket is required";
        }

        let uri;
        let queryString = "";

        if (operationName === "ListObjectsV2") {
            uri = "/" + String(bucket);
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
        } else if (
            operationName === "GetObject" ||
            operationName === "PutObject" ||
            operationName === "DeleteObject"
        ) {
            if (body.Key == null || body.Key === "") {
                throw "S3 request body.Key is required for " + operationName;
            }
            // Keep key slash segments as path separators (path-style object URL).
            uri = "/" + String(bucket) + "/" + String(body.Key).replace(/^\/+/, "");
        } else {
            throw "Unsupported S3 operationName: " + operationName;
        }

        const pathWithQuery = queryString ? uri + "?" + queryString : uri;
        context.setUrl(context.getData("hostId"), pathWithQuery);
        context.setProperty("uri", uri);
        context.setProperty("queryString", queryString);
        context.setProperty("s3_operation", operationName);
    });
