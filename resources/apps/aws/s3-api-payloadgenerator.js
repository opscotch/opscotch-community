doc
    .description("Map aws-services s3-request { operationName, body } to S3 REST method, headers, and payload.")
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
    .run(() => {
        const input = JSON.parse(context.getBody());
        const operationName = input.operationName;
        const body = input.body;
        const bytes = context.bytes();

        context.removeAllHeaders();

        let method;
        let textPayload = null;
        let binaryPayload = null;
        let hashHandle = null;
        let releaseHash = false;

        if (operationName === "GetObject" || operationName === "ListObjectsV2") {
            method = "GET";
            hashHandle = bytes.createFromString("");
            releaseHash = true;
        } else if (operationName === "DeleteObject") {
            method = "DELETE";
            hashHandle = bytes.createFromString("");
            releaseHash = true;
        } else {
            method = "PUT";
            const contentType = body.ContentType != null && body.ContentType !== ""
                ? String(body.ContentType)
                : "application/octet-stream";
            context.setHeader("Content-Type", contentType);
            if (body.IfNoneMatch != null && body.IfNoneMatch !== "") {
                context.setHeader("If-None-Match", String(body.IfNoneMatch));
            }
            // Prefer BodyBase64 for opaque/binary objects (Parquet). Body remains for JSON/text.
            if (body.BodyBase64 != null && String(body.BodyBase64).length > 0) {
                binaryPayload = bytes.base64ToBinary(String(body.BodyBase64));
                // S3 accepts UNSIGNED-PAYLOAD. Hashing the same binary handle then
                // setBody(handle) has produced XAmzContentSHA256Mismatch in Lambda
                // (apps-source #476) even when SigV4 used the precomputed header.
                context.setHeader("x-amz-content-sha256", "UNSIGNED-PAYLOAD");
                hashHandle = null;
            } else {
                textPayload = body.Body != null ? String(body.Body) : "";
                hashHandle = bytes.createFromString(textPayload);
                releaseHash = true;
            }
        }

        if (hashHandle != null) {
            const payloadHash = bytes.binaryToHex(bytes.sha256(hashHandle)).toLowerCase();
            context.setHeader("x-amz-content-sha256", payloadHash);
        }

        context.setHttpMethod(method);
        context.setProperty("method", method);
        context.setProperty("s3_operation", operationName);
        if (binaryPayload != null) {
            // Prefer setStream: setBody(ByteBufferHandle) historically stringified the
            // handle id (random int) and uploaded that as the S3 object body (#477).
            context.setBody(null);
            context.setStream(bytes.reader(binaryPayload));
        } else if (textPayload != null) {
            context.setStream(null);
            context.setBody(textPayload);
        } else {
            context.setStream(null);
            context.setBody("");
        }
        if (releaseHash && hashHandle != null) {
            bytes.release([hashHandle]);
        }
    });
