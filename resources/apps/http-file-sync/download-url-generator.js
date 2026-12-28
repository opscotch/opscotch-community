doc
    .description("GET the configured zip path from the bootstrap host id.")
    .dataSchema({
        type: "object",
        required: ["hostId", "path"],
        additionalProperties: true,
        properties: {
            hostId: { type: "string", minLength: 1 },
            path: { type: "string", minLength: 1 }
        }
    })
    .run(function () {
        var path = String(context.getData("path"));
        if (path.charAt(0) !== "/") {
            path = "/" + path;
        }
        context.setHttpMethod("GET");
        context.setUrl(context.getData("hostId"), path);
    });
