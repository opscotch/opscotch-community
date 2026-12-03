doc
    .description("Build path-style or virtual-hosted S3 request URL from an aws-services { operationName, body } envelope.")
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
                },
                addressingStyle: {
                    type: "string",
                    enum: ["path", "virtual"],
                    description: "S3 URL style. Prefer bootstrap/step data — urlGenerator cannot call getRestrictedDataFromHost."
                },
                virtualHosted: {
                    type: "boolean",
                    description: "Alias for addressingStyle=virtual when set true."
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

        const hostId = context.getData("hostId");
        // urlGenerator runs in JavascriptContext, which does not expose
        // getRestrictedDataFromHost (auth-only). Read style from merged step data.
        let addressingStyle = "path";
        const styleData = context.getData("addressingStyle");
        const virtualFlag = context.getData("virtualHosted");
        if (styleData === "virtual" || virtualFlag === "true" || virtualFlag === true) {
            addressingStyle = "virtual";
        } else if (typeof context.getRestrictedDataFromHost === "function") {
            try {
                const hostData = JSON.parse(context.getRestrictedDataFromHost(hostId));
                if (hostData && (hostData.addressingStyle === "virtual" || hostData.virtualHosted === true)) {
                    addressingStyle = "virtual";
                }
            } catch (error) {
                addressingStyle = "path";
            }
        }

        let uri;
        let queryString = "";

        if (operationName === "ListObjectsV2") {
            uri = addressingStyle === "virtual" ? "/" : "/" + awsEncode(String(bucket));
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
            // Keep key slash segments as path separators.
            // Encode each segment so Athena-style keys (year=2026) match AWS CLI request URIs.
            const keyPath = String(body.Key)
                .replace(/^\/+/, "")
                .split("/")
                .map((seg) => awsEncode(seg))
                .join("/");
            if (addressingStyle === "virtual") {
                // Host already carries the bucket ({bucket}.s3.{region}.amazonaws.com).
                uri = "/" + keyPath;
            } else {
                uri = "/" + awsEncode(String(bucket)) + "/" + keyPath;
            }
        }

        const pathWithQuery = queryString ? uri + "?" + queryString : uri;
        context.setUrl(hostId, pathWithQuery);
        context.setProperty("uri", uri);
        context.setProperty("queryString", queryString);
        context.setProperty("s3_operation", operationName);
        context.setProperty("s3_addressing_style", addressingStyle);
    });
