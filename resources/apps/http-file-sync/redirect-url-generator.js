doc
    .description("GET a redirect Location through the current host id or a bootstrap redirectHosts mapping.")
    .dataSchema({
        type: "object",
        additionalProperties: true,
        properties: {
            redirectHosts: {
                type: "object",
                additionalProperties: { type: "string", minLength: 1 }
            }
        }
    })
    .inSchema({
        type: "object",
        required: ["location", "currentHostId"],
        additionalProperties: true,
        properties: {
            location: { type: "string", minLength: 1 },
            currentHostId: { type: "string", minLength: 1 },
            hop: { type: "number" }
        }
    })
    .run(function () {
        function fail(message) {
            context.addUserError(message);
        }

        function redirectMap() {
            var raw = context.getData("redirectHosts");
            if (raw == null || raw === "") {
                return {};
            }
            try {
                var parsed = JSON.parse(raw);
                if (parsed && typeof parsed === "object") {
                    return parsed;
                }
            } catch (e) {
                return {};
            }
            return {};
        }

        function matchHost(location, map) {
            var bases = Object.keys(map);
            bases.sort(function (a, b) {
                return b.length - a.length;
            });
            for (var i = 0; i < bases.length; i++) {
                var base = String(bases[i]);
                if (!base) {
                    continue;
                }
                if (location.indexOf(base) !== 0) {
                    continue;
                }
                var next = location.charAt(base.length);
                if (next !== "" && next !== "/" && next !== "?") {
                    continue;
                }
                return {
                    hostId: String(map[base]),
                    path: location.substring(base.length)
                };
            }
            return null;
        }

        var input = JSON.parse(context.getBody() || "{}");
        var location = String(input.location || "");
        var currentHostId = String(input.currentHostId || "");
        var hostId = "";
        var path = "";

        if (location.charAt(0) === "/" && location.charAt(1) !== "/") {
            hostId = currentHostId;
            path = location;
        } else {
            var matched = matchHost(location, redirectMap());
            if (matched == null) {
                fail("redirect Location did not match a bootstrap redirect host");
                return;
            }
            hostId = matched.hostId;
            path = matched.path;
        }

        if (!hostId) {
            fail("redirect host id was empty");
            return;
        }
        if (!path) {
            path = "/";
        } else if (path.charAt(0) === "?") {
            path = "/" + path;
        } else if (path.charAt(0) !== "/") {
            path = "/" + path;
        }

        context.setProperty("redirectHostId", hostId);
        context.setHttpMethod("GET");
        context.setUrl(hostId, path);
    });
