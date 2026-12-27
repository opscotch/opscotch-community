doc
    .description("Return the backend status and body to the original HTTP client, or a proxy error when no route matched.")
    .run(() => {
        function headerValues(name) {
            var raw = context.getHeader(name);
            if (raw == null || raw === "") {
                return [];
            }
            if (Array.isArray(raw)) {
                return raw.map(function (value) { return String(value); });
            }
            var text = String(raw);
            try {
                var parsed = JSON.parse(text);
                if (Array.isArray(parsed)) {
                    return parsed.map(function (value) { return String(value); });
                }
            } catch (e) {
                // The runtime returns a JSON array string; the unit-test shim may return a plain header value.
            }
            return [text];
        }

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

        context.removeAllHeaders();
        if (contentType) {
            context.setHeader("content-type", contentType);
        }
        context.setProperty("status_code", status == null || status === "" ? "200" : String(status));
        context.setBody(body == null ? "" : String(body));
    });
