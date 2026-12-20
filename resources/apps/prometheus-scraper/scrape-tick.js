doc
  .description("Dispatch configured scrape targets (or body.targetId / body.targets) to scrape-target.")
  .asUserErrors()
  .inSchema({
    description: "Optional filter for scrape-now. Timer ticks are null/empty and scrape all bootstrap targets.",
    oneOf: [
      { type: "null" },
      {
        type: "object",
        additionalProperties: true,
        properties: {
          targetId: { type: "string" },
          targets: { type: "array", items: { type: "string" } }
        }
      }
    ]
  })
  .dataSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      debug_log: {},
      targets: { type: "array" },
      defaultPath: { type: "string" }
    }
  })
  .outSchema({
    type: "object",
    required: ["ok", "dispatched", "targets"],
    additionalProperties: false,
    properties: {
      ok: { type: "boolean" },
      dispatched: { type: "integer", minimum: 0 },
      targets: { type: "array", items: { type: "string" } }
    }
  })
  .run(function () {
    function log(message) {
      if (context.getData("debug_log") === true || context.getData("debug_log") === "true") {
        console.log(message);
      }
    }

    var data = {};
    try {
      data = JSON.parse(context.getData() || "{}");
    } catch (e) {
      data = {};
    }
    var configured = Array.isArray(data.targets) ? data.targets : [];
    var defaultPath = data.defaultPath != null ? String(data.defaultPath) : "/metrics";

    var filterIds = null;
    try {
      var req = JSON.parse(context.getBody() || "{}");
      if (req && typeof req === "object") {
        if (Array.isArray(req.targets) && req.targets.length > 0) {
          filterIds = {};
          for (var i = 0; i < req.targets.length; i += 1) filterIds[String(req.targets[i])] = true;
        } else if (req.targetId != null && String(req.targetId).length > 0) {
          filterIds = {};
          filterIds[String(req.targetId)] = true;
        }
      }
    } catch (e2) { /* empty / non-json body = all targets */ }

    var dispatched = [];
    for (var t = 0; t < configured.length; t += 1) {
      var target = configured[t];
      if (!target || typeof target !== "object") continue;
      var id = target.id != null ? String(target.id) : ("target-" + t);
      if (filterIds && !filterIds[id]) continue;
      if (target.hostRef == null || String(target.hostRef).length === 0) {
        context.sendMetric("prometheus_scraper.tick.skipped_invalid", 1);
        log("skip target without hostRef: " + id);
        continue;
      }

      var payload = {
        id: id,
        hostRef: String(target.hostRef),
        path: target.path != null ? String(target.path) : defaultPath,
        scrapeKind: target.scrapeKind != null ? String(target.scrapeKind) : "exposition"
      };

      context.sendMetric("prometheus_scraper.tick.dispatch", 1);
      var state = context.sendToStep("scrape-target", JSON.stringify(payload));
      if (state.isErrored()) {
        context.sendMetric("prometheus_scraper.tick.dispatch_errors", 1);
        log("scrape-target failed for " + id + ": " + state.getFirstError(state.getAllErrors()));
      } else {
        dispatched.push(id);
      }
    }

    context.removeAllHeaders();
    context.setBody(JSON.stringify({
      ok: true,
      dispatched: dispatched.length,
      targets: dispatched
    }));
  });
