doc
    .description("Restore the original inbound HTTP body before the in-process backend call.")
    .run(() => {
        var body = context.getProperty("proxy_request_body");
        context.setBody(body == null ? "" : String(body));
    });
