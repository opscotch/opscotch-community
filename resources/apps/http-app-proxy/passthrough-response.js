// @opscotch-include "apps/http-app-proxy/libs/header-values.js"

doc
    .description("Return the backend status and body to the original HTTP client, or a proxy error when no route matched.")
    .run(() => {
        function backendContentType() {
            var values = headerValues("content-type");
            var inbound = String(context.getProperty("proxy_request_content_type") || "");
            var backendValues = [];
            for (var i = 0; i < values.length; i++) {
                if (!inbound || values[i] !== inbound) {
                    backendValues.push(values[i]);
                }
            }
            if (backendValues.length) {
                return backendValues[backendValues.length - 1];
            }
            return values.length ? values[values.length - 1] : null;
        }

        if (String(context.getProperty("proxy_matched")) !== "true") {
            context.removeAllHeaders();
            context.setProperty("status_code", String(context.getProperty("proxy_status") || "404"));
            context.setHeader("content-type", "application/json");
            context.setBody(String(context.getProperty("proxy_error_body") || "{\"error\":\"no route\"}"));
            return;
        }

        var status = context.getProperty("status_code");
        var contentType = backendContentType();
        var body = context.getBody();
        var responseAllowlist = readAllowlist(readBootstrapData(), "allowedResponseHeaders");
        var responseHeaders = {};

        if (responseAllowlist == null) {
            if (contentType) {
                responseHeaders["content-type"] = [contentType];
            }
        } else {
            var inboundHeaders = readJsonProperty("proxy_inbound_headers");
            for (var i = 0; i < responseAllowlist.length; i++) {
                var name = responseAllowlist[i];
                if (name === "content-type") {
                    continue;
                }
                var values = backendHeaderValues(name, inboundHeaders[name] || []);
                if (values.length) {
                    responseHeaders[name] = values;
                }
            }
            if (contentType) {
                responseHeaders["content-type"] = [contentType];
            }
        }

        context.removeAllHeaders();
        applyHeaderMap(responseHeaders);
        context.setProperty("status_code", status == null || status === "" ? "200" : String(status));
        context.setBody(body == null ? "" : String(body));
    });
