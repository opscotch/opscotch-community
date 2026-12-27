// @opscotch-include "apps/http-app-proxy/libs/header-values.js"

doc
    .description("Restore the original inbound HTTP body and the allowed request headers before the in-process backend call.")
    .run(() => {
        var body = context.getProperty("proxy_request_body");
        var forwardHeaders = readJsonProperty("proxy_forward_request_headers");
        context.removeAllHeaders();
        applyHeaderMap(forwardHeaders);
        context.setBody(body == null ? "" : String(body));
    });
