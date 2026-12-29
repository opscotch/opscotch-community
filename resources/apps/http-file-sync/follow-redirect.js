doc
    .description("Follow an HTTP redirect Location through a mapped bootstrap host, up to maxHops.")
    .dataSchema({
        type: "object",
        required: ["hostId", "maxHops", "redirectStepId"],
        additionalProperties: true,
        properties: {
            hostId: { type: "string", minLength: 1 },
            maxHops: { type: "string", pattern: "^[0-9]+$" },
            redirectStepId: { type: "string", minLength: 1 }
        }
    })
    .run(function () {
        function fail(message) {
            context.sendMetric("http_file_sync.errors", 1);
            context.addUserError(message);
        }

        function headerValue(name) {
            var raw = context.getHeader(name);
            if (raw == null || raw === "") {
                return "";
            }
            try {
                var parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0 && parsed[0] != null) {
                    return String(parsed[0]);
                }
            } catch (e) {
                return String(raw);
            }
            return "";
        }

        function passedState() {
            var raw = context.getPassedMessageAsString() || "";
            if (!raw) {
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

        var location = headerValue("Location");
        if (!location) {
            fail("redirect response had no Location header");
            return;
        }

        var state = passedState();
        var hop = Number(state.hop || 0) + 1;
        var maxHops = Number(context.getData("maxHops"));
        if (hop > maxHops) {
            fail("redirect hop count exceeded maxHops");
            return;
        }

        var currentHostId = String(
            context.getProperty("redirectHostId") || state.currentHostId || context.getData("hostId")
        );
        var next = context.sendToStep(
            context.getData("redirectStepId"),
            JSON.stringify({
                location: location,
                hop: hop,
                currentHostId: currentHostId
            })
        );
        if (next.isErrored()) {
            fail(next.getFirstError(next.getAllErrors()) || "redirect GET failed");
            return;
        }
        context.setBody(next.getBody() || "");
    });
