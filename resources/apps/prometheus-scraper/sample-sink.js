doc
  .description("Sample sink that accepts prometheus-scraper fan-out envelopes for local verification")
  .inSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      source: { type: "string" },
      receivedAt: { type: "number" },
      targetId: { type: "string" },
      hostRef: { type: "string" },
      path: { type: "string" },
      scrapeKind: { type: "string" },
      samples: { type: "array" }
    }
  })
  .run(function () {
    var body = context.getBody();
    if (context.getData("debug_log") === true || context.getData("debug_log") === "true") {
      console.log("prometheus-sample-sink received: " + body);
    }
    var parsed = {};
    try {
      parsed = JSON.parse(body || "{}");
    } catch (e) {
      parsed = {};
    }
    context.setBody(JSON.stringify({
      ok: true,
      received: true,
      targetId: parsed.targetId || null,
      sampleCount: Array.isArray(parsed.samples) ? parsed.samples.length : 0
    }));
  });
