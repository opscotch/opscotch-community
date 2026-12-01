doc
    .description("Map aws-services s3-request { operationName, body } to S3 REST method, headers, and payload.")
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
    .run(() => {
        const input = JSON.parse(context.getBody() || "{}");
        const operationName = String(input.operationName || "");
        const body = input.body || {};

        context.removeAllHeaders();

        let method;
        let payload = "";

        if (operationName === "GetObject" || operationName === "ListObjectsV2") {
            method = "GET";
        } else if (operationName === "DeleteObject") {
            method = "DELETE";
        } else if (operationName === "PutObject") {
            method = "PUT";
            payload = body.Body != null ? String(body.Body) : "";
            const contentType = body.ContentType != null && body.ContentType !== ""
                ? String(body.ContentType)
                : "application/octet-stream";
            context.setHeader("Content-Type", contentType);
            if (body.IfNoneMatch != null && body.IfNoneMatch !== "") {
                context.setHeader("If-None-Match", String(body.IfNoneMatch));
            }
        } else {
            throw "Unsupported S3 operationName: " + operationName;
        }

        const bytes = context.bytes();
        const payloadHash = bytes.binaryToHex(bytes.sha256(bytes.createFromString(payload))).toLowerCase();
        context.setHeader("x-amz-content-sha256", payloadHash);

        context.setHttpMethod(method);
        context.setProperty("method", method);
        context.setProperty("s3_operation", operationName);
        context.setBody(payload);
    });
