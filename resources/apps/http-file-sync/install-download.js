doc
    .description("Verify downloaded zip bytes and install them with a temp write plus overwrite move.")
    .dataSchema({
        type: "object",
        required: ["expectedSha256", "fileAccessId", "zipFileName", "tempFileName"],
        additionalProperties: true,
        properties: {
            expectedSha256: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
            fileAccessId: { type: "string", minLength: 1 },
            zipFileName: { type: "string", minLength: 1 },
            tempFileName: { type: "string", minLength: 1 },
            authorPublicKeyId: { type: "string" },
            authorPublicKeyHex: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
            signatureHex: { type: "string" },
            signaturePath: { type: "string" },
            signatureHeader: { type: "string" }
        }
    })
    .outSchema({
        type: "object",
        required: ["status", "sha256"],
        additionalProperties: false,
        properties: {
            status: { type: "string" },
            sha256: { type: "string" }
        }
    })
    .run(function () {
        function reject(message, digest) {
            context.sendMetric("http_file_sync.rejected", 1);
            context.addUserError(message);
            context.setBody(JSON.stringify({ status: "rejected", sha256: digest || "" }));
        }

        function headerValue(name) {
            var raw = context.getHeader(name);
            if (raw == null || raw === "") {
                return "";
            }
            try {
                var parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0 && parsed[0] != null) {
                    return String(parsed[0]);
                }
            } catch (e) {
                return String(raw);
            }
            return "";
        }

        var stream = context.getStream();
        if (stream == null) {
            reject("zip response had no binary stream; the host must send a binary Content-Type such as application/zip or application/octet-stream");
            return;
        }

        var bytes = context.bytes();
        var payload = stream.readAll();
        var digest = bytes.binaryToHex(bytes.sha256(bytes.copy(payload))).toLowerCase();
        var expected = String(context.getData("expectedSha256")).toLowerCase();
        if (digest !== expected) {
            reject("zip SHA-256 did not match the expected hash", digest);
            return;
        }

        var authorPublicKeyId = context.getData("authorPublicKeyId") || "";
        var authorPublicKeyHex = context.getData("authorPublicKeyHex") || "";
        if (authorPublicKeyId || authorPublicKeyHex) {
            var signatureHex = context.getData("signatureHex") || "";
            var signaturePath = context.getData("signaturePath") || "";
            var signatureHeader = context.getData("signatureHeader") || "";
            if (!signatureHex && signatureHeader) {
                signatureHex = headerValue(signatureHeader);
            }
            if (!signatureHex && signaturePath) {
                var sidecar = context.sendToStep("download-signature", "{}");
                if (sidecar.isErrored()) {
                    reject(sidecar.getFirstError(sidecar.getAllErrors()) || "signature download failed");
                    return;
                }
                signatureHex = JSON.parse(sidecar.getBody() || "{}").signatureHex || "";
            }
            signatureHex = String(signatureHex).replace(/\s+/g, "");
            if (!signatureHex) {
                reject("author signature is required when an author public key is set");
                return;
            }
            if (!authorPublicKeyId || !context.crypto().validateKey(authorPublicKeyId, "sign", "public")) {
                if (!authorPublicKeyHex) {
                    reject("author public key is not registered");
                    return;
                }
                authorPublicKeyId = context.crypto().registerKey(
                    "sign",
                    "public",
                    bytes.hexToBinary(authorPublicKeyHex)
                );
            }
            var verified = context.crypto().verifySignature(
                bytes.hexToBinary(signatureHex),
                payload,
                authorPublicKeyId
            );
            if (!verified) {
                reject("author signature verification failed");
                return;
            }
        }

        var files = context.files(context.getData("fileAccessId"));
        var tempFileName = context.getData("tempFileName");
        var zipFileName = context.getData("zipFileName");
        files.writeBinary(tempFileName, payload, 0);
        files.move(tempFileName, context.getData("fileAccessId"), zipFileName, false, true);
        context.setBody(JSON.stringify({ status: "installed", sha256: digest }));
    });
