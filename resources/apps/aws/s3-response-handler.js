doc
    .description("Normalize s3-request HTTP responses into binder-friendly JSON status/body shapes.")
    .run(() => {
        const status = Number(context.getProperty("status_code") || 0);
        const operation = String(context.getProperty("s3_operation") || "");
        const rawBody = context.getBody();

        const asObject = (value) => {
            if (value == null) {
                return {};
            }
            if (typeof value === "object") {
                return value;
            }
            return {};
        };

        const parseXmlJson = (xml) => {
            if (xml == null || xml === "") {
                return {};
            }
            if (typeof context.xmlToJson !== "function") {
                throw "xmlToJson is required to parse S3 XML responses";
            }
            try {
                return JSON.parse(context.xmlToJson(String(xml)));
            } catch (error) {
                return {};
            }
        };

        const normalizeContents = (contents) => {
            if (contents == null) {
                return [];
            }
            const list = Array.isArray(contents) ? contents : [contents];
            const out = [];
            for (let i = 0; i < list.length; i += 1) {
                const item = list[i];
                if (item == null) {
                    continue;
                }
                if (typeof item === "string") {
                    out.push({ Key: item });
                    continue;
                }
                if (typeof item === "object" && item.Key != null) {
                    out.push({ Key: String(item.Key) });
                }
            }
            return out;
        };

        const errorPayload = (parsed) => {
            const root = asObject(parsed);
            const errorNode = asObject(root.Error || root.ErrorResponse || root);
            const code = String(errorNode.Code || errorNode.code || errorNode.__type || "").split("#").pop();
            const message = errorNode.Message || errorNode.message || errorNode.msg || "";
            const payload = {};
            if (code) {
                payload.Code = code;
                payload.__type = code;
            }
            if (message) {
                payload.Message = String(message);
            }
            return payload;
        };

        if (status >= 200 && status < 300) {
            if (operation === "ListObjectsV2") {
                const parsed = parseXmlJson(rawBody);
                const listBucket = asObject(parsed.ListBucketResult || parsed);
                const payload = {
                    Contents: normalizeContents(listBucket.Contents),
                    IsTruncated: listBucket.IsTruncated === true || listBucket.IsTruncated === "true"
                };
                if (listBucket.NextContinuationToken) {
                    payload.NextContinuationToken = String(listBucket.NextContinuationToken);
                }
                if (listBucket.KeyCount != null && listBucket.KeyCount !== "") {
                    payload.KeyCount = Number(listBucket.KeyCount);
                }
                if (listBucket.Name) {
                    payload.Name = String(listBucket.Name);
                }
                if (listBucket.Prefix != null && listBucket.Prefix !== "") {
                    payload.Prefix = String(listBucket.Prefix);
                }
                context.setBody(JSON.stringify(payload));
                return;
            }

            if (operation === "PutObject" || operation === "DeleteObject") {
                if (rawBody == null || rawBody === "") {
                    context.setBody("{}");
                }
                return;
            }

            // GetObject: leave object bytes/JSON body untouched for binders.
            return;
        }

        const parsed = (() => {
            const text = rawBody == null ? "" : String(rawBody);
            if (!text) {
                return {};
            }
            try {
                return JSON.parse(text);
            } catch (error) {
                return parseXmlJson(text);
            }
        })();

        context.setBody(JSON.stringify(errorPayload(parsed)));
    });
