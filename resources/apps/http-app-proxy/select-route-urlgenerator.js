doc
    .description("Match the inbound HTTP path to a configured backend host and prepare the outbound in-process URL.")
    .inSchema({
        type: "object",
        required: ["path", "method"],
        properties: {
            path: { type: "string" },
            method: { type: "string" },
            query: { type: ["string", "null"] },
            body: { type: ["string", "null"] },
            uri: { type: "string" }
        }
    })
    .run(() => {
        function readData() {
            try {
                return JSON.parse(context.getData() || "{}");
            } catch (e) {
                return {};
            }
        }

        function normalizePrefix(prefix) {
            var value = String(prefix || "");
            if (!value) {
                return "";
            }
            if (value.charAt(0) !== "/") {
                value = "/" + value;
            }
            if (value.length > 1 && value.charAt(value.length - 1) === "/") {
                value = value.substring(0, value.length - 1);
            }
            return value;
        }

        function pathMatches(path, prefix) {
            if (prefix === "/") {
                return path.charAt(0) === "/";
            }
            return path === prefix || path.indexOf(prefix + "/") === 0;
        }

        function stripPrefix(path, prefix) {
            if (prefix === "/") {
                return path;
            }
            if (path === prefix) {
                return "/";
            }
            var remainder = path.substring(prefix.length);
            return remainder.charAt(0) === "/" ? remainder : "/" + remainder;
        }

        var request = JSON.parse(context.getBody() || "{}");
        var path = String(request.path || "/");
        var method = String(request.method || "GET");
        var query = request.query == null ? "" : String(request.query).replace(/^\?/, "");
        var body = request.body == null ? "" : String(request.body);
        var data = readData();
        var routes = Array.isArray(data.routes) ? data.routes.slice() : [];

        routes.sort(function (left, right) {
            return normalizePrefix(right && right.prefix).length - normalizePrefix(left && left.prefix).length;
        });

        var matched = null;
        for (var i = 0; i < routes.length; i++) {
            var route = routes[i] || {};
            var prefix = normalizePrefix(route.prefix);
            if (!prefix || !route.hostId) {
                continue;
            }
            if (pathMatches(path, prefix)) {
                matched = {
                    prefix: prefix,
                    hostId: String(route.hostId),
                    stripPrefix: route.stripPrefix !== false
                };
                break;
            }
        }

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

        var inboundContentTypes = headerValues("content-type");
        context.setProperty("proxy_request_body", body);
        context.setProperty("proxy_request_method", method);
        context.setProperty("proxy_request_path", path);
        context.setProperty("proxy_request_content_type", inboundContentTypes.length ? inboundContentTypes[0] : "");

        if (!matched) {
            context.setProperty("proxy_matched", "false");
            context.setProperty("proxy_status", "404");
            context.setProperty("proxy_error_body", JSON.stringify({
                error: "no route",
                path: path
            }));
            context.setHttpMethod(method);
            context.setUrl("unmatched", path);
            return;
        }

        var outboundPath = matched.stripPrefix ? stripPrefix(path, matched.prefix) : path;
        var pathWithQuery = query ? outboundPath + "?" + query : outboundPath;

        context.setProperty("proxy_matched", "true");
        context.setProperty("proxy_host_id", matched.hostId);
        context.setProperty("proxy_outbound_path", outboundPath);
        context.setHttpMethod(method);
        context.setUrl(matched.hostId, pathWithQuery);
    });
