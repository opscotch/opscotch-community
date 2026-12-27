doc
    .description("Return HTTP 404 for a proxy path that did not match a configured route.")
    .inSchema({
        type: "object",
        required: ["path"],
        properties: {
            path: { type: "string" }
        }
    })
    .run(() => {
        var request = JSON.parse(context.getBody() || "{}");
        context.removeAllHeaders();
        context.setProperty("status_code", "404");
        context.setHeader("content-type", "application/json");
        context.setBody(JSON.stringify({
            error: "no route",
            path: String(request.path || "/")
        }));
    });
