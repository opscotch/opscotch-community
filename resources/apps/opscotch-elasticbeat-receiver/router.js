doc
    .description("Routes inbound Elasticsearch-compatible HTTP requests to cluster-info, bulk-ingest, or stub-ok handlers")
    .run(() => {
        function log(message) {
            if (context.getData("debug_log") === true || context.getData("debug_log") === "true") {
                console.log(message);
            }
        }

        function setResponse(statusCode, contentType, body) {
            context.setProperty("status_code", String(statusCode));
            context.removeHeader("content-type");
            if (contentType != null) {
                context.setHeader("content-type", contentType);
            }
            context.setBody(body == null ? "" : body);
        }

        function invoke(stepId, body) {
            var shouldEnd = false;
            var responseStatus = 500;
            try {
                var returnedContext = context.sendToStep(stepId, body == null ? "" : String(body));
                if (returnedContext == null) {
                    setResponse(500, "application/json", JSON.stringify({ error: "handler returned no context" }));
                    shouldEnd = true;
                } else if (returnedContext.isErrored()) {
                    var errors = returnedContext.getAllErrors();
                    log("handler errored: " + JSON.stringify(errors));
                    setResponse(500, "application/json", JSON.stringify({ error: "handler failed", details: errors }));
                    shouldEnd = true;
                } else {
                    var status = returnedContext.getProperty("status_code");
                    var statusCode = status == null || status === "" ? 200 : parseInt(String(status), 10);
                    if (isNaN(statusCode)) {
                        statusCode = 200;
                    }

                    var contentTypeProp = returnedContext.getProperty("content_type");
                    var contentType;
                    if (contentTypeProp === "") {
                        contentType = null;
                    } else if (contentTypeProp == null) {
                        contentType = "application/json";
                    } else {
                        contentType = String(contentTypeProp);
                    }

                    setResponse(statusCode, contentType, returnedContext.getBody());
                    responseStatus = statusCode;
                    shouldEnd = true;
                }
            } catch (e) {
                log("invoke failed: " + e.message);
                setResponse(500, "application/json", JSON.stringify({ error: e.message }));
                shouldEnd = true;
            }

            // context.end() throws OPSCOTCH_END_STEP as a control-flow signal.
            // Keep it outside the catch so it is not converted into HTTP 500.
            if (shouldEnd) {
                context.sendMetric("elasticbeat_receiver.http.responses." + String(responseStatus), 1);
                if (responseStatus >= 500) {
                    context.sendMetric("elasticbeat_receiver.http.errors", 1);
                }
                context.end();
            }
        }

        var event = {};
        var rawEvent = context.getProperty("es_http_event");
        if (rawEvent != null && rawEvent !== "") {
            try {
                event = JSON.parse(String(rawEvent));
            } catch (e) {
                event = {};
            }
        }

        var method = String(event.method || "GET").toUpperCase();
        var path = "/";
        if (typeof event.path === "string" && event.path.length > 0) {
            path = event.path;
        } else if (typeof event.uri === "string" && event.uri.length > 0) {
            path = event.uri;
        } else if (typeof event.rawPath === "string" && event.rawPath.length > 0) {
            path = event.rawPath;
        } else if (typeof event.url === "string" && event.url.length > 0) {
            path = event.url.replace(/^https?:\/\/[^/]+/i, "").split("?")[0] || "/";
        }
        var queryIndex = path.indexOf("?");
        if (queryIndex >= 0) {
            path = path.substring(0, queryIndex);
        }
        if (path.length === 0) {
            path = "/";
        }

        log("es-http " + method + " " + path);
        context.sendMetric("elasticbeat_receiver.http.requests." + method, 1);

        if (method === "GET" && (path === "/" || path === "")) {
            invoke("cluster-info", "");
            return;
        }

        if ((method === "POST" || method === "PUT") && (path === "/_bulk" || path.indexOf("/_bulk/") === 0 || /\/_bulk$/.test(path))) {
            invoke("bulk-ingest", context.getBody());
            return;
        }

        invoke("stub-ok", JSON.stringify({
            method: method,
            path: path
        }));
    });
