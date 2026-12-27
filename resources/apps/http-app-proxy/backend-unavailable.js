doc
    .description("Return HTTP 502 when the selected in-process backend cannot be reached.")
    .run(() => {
        context.removeAllHeaders();
        context.setProperty("status_code", "502");
        context.setHeader("content-type", "application/json");
        context.setBody(JSON.stringify({
            error: "backend unavailable",
            hostId: context.getProperty("proxy_host_id") || null
        }));
    });
