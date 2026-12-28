doc
    .description("Test-only origin that serves fixture zip bytes, an optional sidecar signature, and a missing Content-Type variant.")
    .dataSchema({
        type: "object",
        additionalProperties: true,
        properties: {
            fixtureFileAccessId: { type: "string" },
            fixtureZipName: { type: "string" },
            fixtureSignatureName: { type: "string" },
            fixtureContentType: { type: "string" }
        }
    })
    .run(function () {
        var request = JSON.parse(context.getBody() || "{}");
        var path = request.path || "";
        var files = context.files(context.getData("fixtureFileAccessId") || "zip-source");
        context.removeAllHeaders();

        if (path === "/ui.zip.sig") {
            var signatureName = context.getData("fixtureSignatureName") || "ui-v2.zip.sig";
            context.setHeader("Content-Type", "text/plain");
            context.setBody(files.read(signatureName));
            context.setProperty("status_code", "200");
            return;
        }

        if (path !== "/ui.zip" && path !== "/ui-noct.zip") {
            context.setProperty("status_code", "404");
            context.setBody("missing");
            return;
        }

        var zipName = context.getData("fixtureZipName") || "ui-v2.zip";
        var contentType = context.getData("fixtureContentType");
        if (path === "/ui-noct.zip") {
            contentType = "";
        }
        if (contentType) {
            context.setHeader("Content-Type", contentType);
        }
        context.setStream(files.reader(zipName));
        context.setProperty("status_code", "200");
    });
