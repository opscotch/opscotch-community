doc
    .description("Test-only origin that serves fixture zip bytes, an optional sidecar signature, redirect responses, and a missing Content-Type variant.")
    .dataSchema({
        type: "object",
        additionalProperties: true,
        properties: {
            fixtureFileAccessId: { type: "string" },
            fixtureZipName: { type: "string" },
            fixtureSignatureName: { type: "string" },
            fixtureContentType: { type: "string" },
            fixtureRedirectStatus: { type: "string" },
            fixtureRedirectLocation: { type: "string" }
        }
    })
    .run(function () {
        var request = JSON.parse(context.getBody() || "{}");
        var path = request.path || "";
        var queryAt = path.indexOf("?");
        if (queryAt >= 0) {
            path = path.substring(0, queryAt);
        }
        var files = context.files(context.getData("fixtureFileAccessId") || "zip-source");
        context.removeAllHeaders();

        function redirect(status, location) {
            context.setHeader("Location", location);
            context.setProperty("status_code", String(status));
            context.setBody("");
        }

        if (path === "/redir.zip" || path === "/redir.zip.sig") {
            redirect(
                context.getData("fixtureRedirectStatus") || "302",
                context.getData("fixtureRedirectLocation") || (path === "/redir.zip.sig" ? "/ui.zip.sig" : "/ui.zip")
            );
            return;
        }

        if (path === "/chain-a.zip") {
            redirect("302", "/chain-b.zip");
            return;
        }

        if (path === "/chain-b.zip") {
            redirect("302", "/ui.zip");
            return;
        }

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
