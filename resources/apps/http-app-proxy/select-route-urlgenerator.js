// @opscotch-include "apps/http-app-proxy/libs/header-values.js"

doc
    .description("Forward the inbound HTTP request to the backend mapped to its path prefix.")
    .inSchema({
        type: "object",
        description: "Inbound HTTP request wrapper received by the proxy.",
        required: ["path", "method"],
        properties: {
            path: { type: "string", description: "Request path used to choose the backend route." },
            method: { type: "string", description: "HTTP method of the inbound request." },
            query: { type: ["string", "null"], description: "Query string from the inbound request." },
            body: { type: ["string", "null"], description: "Request body forwarded to the backend." },
            uri: { type: "string", description: "Full request URI, including the query string." },
            headers: { type: "object", description: "Request headers forwarded to the backend." }
        }
    })
    .run(() => {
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

        function uniqueNames(names) {
            var seen = {};
            var unique = [];
            for (var i = 0; i < names.length; i++) {
                var name = normalizeHeaderName(names[i]);
                if (!name || seen[name]) {
                    continue;
                }
                seen[name] = true;
                unique.push(name);
            }
            return unique;
        }

        var request = JSON.parse(context.getBody() || "{}");
        var path = String(request.path || "/");
        var method = String(request.method || "GET");
        var query = request.query == null ? "" : String(request.query).replace(/^\?/, "");
        var body = request.body == null ? "" : String(request.body);
        var data = readBootstrapData();
        var routes = Array.isArray(data.routes) ? data.routes.slice() : [];
        var requestAllowlist = readAllowlist(data, "allowedRequestHeaders");
        var responseAllowlist = readAllowlist(data, "allowedResponseHeaders");
        var inboundNames = ["content-type"];
        if (responseAllowlist) {
            inboundNames = inboundNames.concat(responseAllowlist);
        }
        var inboundHeaders = captureHeaders(uniqueNames(inboundNames), request);
        var forwardHeaders = {};
        if (requestAllowlist == null) {
            if (inboundHeaders["content-type"]) {
                forwardHeaders["content-type"] = inboundHeaders["content-type"];
            }
        } else {
            forwardHeaders = captureHeaders(requestAllowlist, request);
        }
        var inboundContentTypes = inboundHeaders["content-type"] || [];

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

        context.setProperty("proxy_request_body", body);
        context.setProperty("proxy_request_method", method);
        context.setProperty("proxy_request_path", path);
        context.setProperty("proxy_request_content_type", inboundContentTypes.length ? inboundContentTypes[0] : "");
        context.setProperty("proxy_forward_request_headers", JSON.stringify(forwardHeaders));
        context.setProperty("proxy_inbound_headers", JSON.stringify(inboundHeaders));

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
