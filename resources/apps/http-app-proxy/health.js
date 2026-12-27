doc
    .description("Return a simple liveness response for the HTTP app proxy.")
    .run(() => {
        context.removeAllHeaders();
        context.setProperty("status_code", "200");
        context.setHeader("content-type", "application/json");
        context.setBody(JSON.stringify({ status: "ok" }));
    });
