doc
  .description("GET /_metrics: ask the configured sample source for the current samples and render Prometheus text exposition.")
  .asUserErrors()
  .dataSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      sourceAccessId: {
        type: "string",
        minLength: 1,
        description: "Deployment access id used to call the sample source."
      },
      sourceStepId: {
        type: "string",
        minLength: 1,
        description: "Sample-source step. The step returns { ok, samples }."
      },
      metricNamePattern: {
        type: "string",
        minLength: 1,
        description: "Optional metric-name regular expression. Default is the Prometheus name syntax."
      }
    }
  })
  .run(function () {
    var PROMETHEUS_NAME = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;
    var LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
    var EMPTY_BODY = "# no samples\n";

    function fail(message) {
      throw new Error(message);
    }

    function dataString(key, fallback) {
      try {
        var value = context.getData(key);
        if (value != null && String(value).length > 0) return String(value);
      } catch (error) {
        // unset
      }
      return fallback;
    }

    function metricNamePattern() {
      var configured = dataString("metricNamePattern", "");
      if (!configured) return PROMETHEUS_NAME;
      try {
        return new RegExp(configured);
      } catch (error) {
        fail("metricNamePattern is not a valid regular expression");
      }
    }

    function escapeLabel(value) {
      return String(value).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, "\\\"");
    }

    function renderSample(sample, namePattern) {
      if (!sample || typeof sample !== "object") fail("sample source returned a sample that is not an object");
      var name = sample.name == null ? "" : String(sample.name);
      if (!namePattern.test(name)) fail("sample name is not accepted: " + name);
      var value = typeof sample.value === "number" ? sample.value : Number(sample.value);
      if (!isFinite(value)) fail("sample value is not finite for " + name);
      var labels = sample.labels && typeof sample.labels === "object" && !Array.isArray(sample.labels)
        ? sample.labels
        : {};
      var keys = Object.keys(labels).sort();
      var rendered = "";
      if (keys.length > 0) {
        rendered = "{" + keys.map(function (key) {
          if (!LABEL_NAME.test(key)) fail("sample label name is not accepted: " + key);
          var label = labels[key];
          if (label == null) fail("sample label value is missing for " + key);
          return key + "=\"" + escapeLabel(label) + "\"";
        }).join(",") + "}";
      }
      var line = name + rendered + " " + String(value);
      if (sample.timestampMs != null) {
        var ts = typeof sample.timestampMs === "number" ? sample.timestampMs : Number(sample.timestampMs);
        if (!isFinite(ts) || Math.floor(ts) !== ts || ts < 0 || ts > 9007199254740991) {
          fail("sample timestamp is not a millisecond safe integer for " + name);
        }
        line += " " + String(ts);
      }
      return line;
    }

    function finish(body) {
      context.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
      context.setHeader("Access-Control-Allow-Origin", "*");
      context.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      context.setHeader("Access-Control-Allow-Headers", "*");
      context.setHeader("Access-Control-Allow-Private-Network", "true");
      context.setProperty("status_code", "200");
      context.setBody(body);
    }

    var sourceAccessId = dataString("sourceAccessId", "sample-source");
    var sourceStepId = dataString("sourceStepId", "latest-samples");
    var result = context.sendToStep(sourceAccessId, sourceStepId, JSON.stringify({ operation: "samples" }));
    if (result.isErrored()) {
      fail(sourceStepId + ": " + (result.getFirstError(result.getAllErrors()) || "sample source failed"));
    }
    var body = JSON.parse(result.getBody() || "{}");
    if (!body.ok || !Array.isArray(body.samples)) fail("sample source returned no samples array");

    if (body.samples.length === 0) {
      finish(EMPTY_BODY);
      return;
    }

    var namePattern = metricNamePattern();
    var lines = body.samples.map(function (sample) {
      return renderSample(sample, namePattern);
    });
    lines.sort();
    finish(lines.join("\n") + "\n");
  });
