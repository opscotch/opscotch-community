doc
  .description("Parse exposition response and asynchronously fan out a neutral sample envelope.")
  .asUserErrors()
  .dataSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      debug_log: {},
      fanoutTargets: {
        type: "array",
        items: {
          type: "object",
          required: ["deploymentAccessId", "stepId"],
          properties: {
            deploymentAccessId: { type: "string" },
            stepId: { type: "string" }
          }
        }
      }
    }
  })
  .inPropertySchema({
    type: "object",
    properties: {
      prom_scrape_target: { type: "string" }
    }
  })
  .run(function () {
    function log(message) {
      if (context.getData("debug_log") === true || context.getData("debug_log") === "true") {
        console.log(message);
      }
    }

    function parsePrometheusExposition(text, fallbackTimestampMs) {
      var samples = [];
      var raw = text == null ? "" : String(text);
      var lines = raw.split(/\r?\n/);
      var fallback = fallbackTimestampMs != null && isFinite(Number(fallbackTimestampMs))
        ? Math.floor(Number(fallbackTimestampMs))
        : Date.now();

      for (var i = 0; i < lines.length; i += 1) {
        var line = String(lines[i] || "").trim();
        if (line.length === 0 || line.charAt(0) === "#") continue;

        var match = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{[^}]*\})?\s+([^\s]+)(?:\s+(\d+))?$/);
        if (!match) continue;

        var name = match[1];
        var labelsRaw = match[2];
        var valueRaw = match[3];
        var tsRaw = match[4];
        var value = Number(valueRaw);
        if (!isFinite(value)) continue;

        var labels = {};
        if (labelsRaw && labelsRaw.length > 2) {
          var inner = labelsRaw.substring(1, labelsRaw.length - 1);
          var parts = inner.split(",");
          for (var p = 0; p < parts.length; p += 1) {
            var pair = parts[p].trim();
            if (!pair) continue;
            var eq = pair.indexOf("=");
            if (eq <= 0) continue;
            var key = pair.substring(0, eq).trim();
            var val = pair.substring(eq + 1).trim();
            if (val.charAt(0) === "\"" && val.charAt(val.length - 1) === "\"") {
              val = val.substring(1, val.length - 1).replace(/\\"/g, "\"").replace(/\\\\/g, "\\");
            }
            labels[key] = val;
          }
        }

        var timestampMs = fallback;
        if (tsRaw != null && String(tsRaw).length > 0) {
          var tsNum = Number(tsRaw);
          if (isFinite(tsNum)) {
            timestampMs = Math.floor(tsNum < 1e12 ? tsNum * 1000 : tsNum);
          }
        }

        samples.push({
          name: name,
          labels: labels,
          value: value,
          timestampMs: timestampMs
        });
      }

      return samples;
    }

    var data = {};
    try {
      data = JSON.parse(context.getData() || "{}");
    } catch (e) {
      data = {};
    }
    var targets = Array.isArray(data.fanoutTargets) ? data.fanoutTargets : [];

    var meta = { id: "unknown", hostRef: "", path: "/metrics", scrapeKind: "exposition" };
    try {
      meta = JSON.parse(context.getProperty("prom_scrape_target") || "{}");
    } catch (e2) { /* keep defaults */ }

    var receivedAt = Date.now();
    context.sendMetric("prometheus_scraper.scrape.attempts", 1);

    var bodyText = String(context.getBody() || "");
    var samples = parsePrometheusExposition(bodyText, receivedAt);
    context.sendMetric("prometheus_scraper.scrape.samples", samples.length);
    context.sendMetric("prometheus_scraper.scrape.success", 1);

    var envelope = {
      source: "prometheus-scraper",
      receivedAt: receivedAt,
      targetId: meta.id != null ? String(meta.id) : "unknown",
      hostRef: meta.hostRef != null ? String(meta.hostRef) : "",
      path: meta.path != null ? String(meta.path) : "/metrics",
      scrapeKind: meta.scrapeKind != null ? String(meta.scrapeKind) : "exposition",
      samples: samples
    };
    var payload = JSON.stringify(envelope);

    for (var t = 0; t < targets.length; t += 1) {
      var target = targets[t];
      if (!target || !target.deploymentAccessId || !target.stepId) continue;
      try {
        context.sendMetric("prometheus_scraper.fanout.attempts", 1);
        context.sendToStepAndForget(String(target.deploymentAccessId), String(target.stepId), payload);
      } catch (err) {
        context.sendMetric("prometheus_scraper.fanout.errors", 1);
        log("fanout failed to " + target.deploymentAccessId + "/" + target.stepId + ": " + err.message);
        context.addSystemError("fanout failed to " + target.deploymentAccessId + "/" + target.stepId + ": " + err.message);
      }
    }

    context.removeAllHeaders();
    context.setBody(JSON.stringify({
      ok: true,
      targetId: envelope.targetId,
      hostRef: envelope.hostRef,
      sampleCount: samples.length,
      fanoutTargets: targets.length
    }));
  });
