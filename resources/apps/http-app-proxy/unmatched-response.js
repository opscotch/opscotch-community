doc
    .description("Return HTTP 404 when the request path matches no configured proxy route.")
    .inSchema({
        type: "object",
        description: "Inbound HTTP request that matched no proxy route.",
        required: ["path"],
        properties: {
            path: { type: "string", description: "Request path that matched no configured route." }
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
