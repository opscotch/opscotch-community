doc
    .description("GET the optional sidecar signature path from the bootstrap host id.")
    .dataSchema({
        type: "object",
        required: ["hostId", "signaturePath"],
        additionalProperties: true,
        properties: {
            hostId: { type: "string", minLength: 1 },
            signaturePath: { type: "string", minLength: 1 }
        }
    })
    .run(function () {
        var path = String(context.getData("signaturePath"));
        if (path.charAt(0) !== "/") {
            path = "/" + path;
        }
        context.setHttpMethod("GET");
        context.setUrl(context.getData("hostId"), path);
    });
