doc
    .description("Return a liveness response for the HTTP app proxy.")
    .outSchema({
        type: "object",
        description: "Liveness response returned when the proxy is running.",
        required: ["status"],
        properties: {
            status: { type: "string", description: "Always ok when the proxy is running." }
        }
    })
    .run(() => {
        context.removeAllHeaders();
        context.setProperty("status_code", "200");
        context.setHeader("content-type", "application/json");
        context.setBody(JSON.stringify({ status: "ok" }));
    });
