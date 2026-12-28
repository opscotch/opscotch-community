doc
    .description("Check the local zip, then download and install it when the expected hash is not already present.")
    .dataSchema({
        type: "object",
        required: ["hostId", "path", "expectedSha256", "fileAccessId", "zipFileName", "tempFileName"],
        additionalProperties: true,
        properties: {
            hostId: { type: "string", minLength: 1 },
            path: { type: "string", minLength: 1 },
            expectedSha256: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
            fileAccessId: { type: "string", minLength: 1 },
            zipFileName: { type: "string", minLength: 1 },
            tempFileName: { type: "string", minLength: 1 },
            authorPublicKeyId: { type: "string" },
            authorPublicKeyHex: { type: "string" },
            signatureHex: { type: "string" },
            signaturePath: { type: "string" },
            signatureHeader: { type: "string" }
        }
    })
    .outSchema({
        type: "object",
        required: ["status"],
        additionalProperties: true,
        properties: {
            status: { type: "string" }
        }
    })
    .run(function () {
        var local = context.sendToStep("check-local", "{}");
        if (local.isErrored()) {
            context.sendMetric("http_file_sync.errors", 1);
            context.addUserError(local.getFirstError(local.getAllErrors()) || "local zip check failed");
            context.setBody(JSON.stringify({ status: "error" }));
            return;
        }

        var localBody = JSON.parse(local.getBody() || "{}");
        if (localBody.unchanged === true) {
            context.sendMetric("http_file_sync.unchanged", 1);
            context.setBody(JSON.stringify({ status: "unchanged" }));
            return;
        }

        var download = context.sendToStep("download-zip", "{}");
        if (download.isErrored()) {
            context.addUserError(download.getFirstError(download.getAllErrors()) || "zip download rejected");
            context.setBody(JSON.stringify({ status: "rejected" }));
            return;
        }

        context.sendMetric("http_file_sync.installed", 1);
        context.setBody(download.getBody() || JSON.stringify({ status: "installed" }));
    });
