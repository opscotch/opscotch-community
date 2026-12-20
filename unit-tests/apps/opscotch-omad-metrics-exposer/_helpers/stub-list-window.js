doc
  .description("Test stub for metric-store list-window.")
  .run(function () {
    var request = JSON.parse(context.getBody() || "{}");
    var keys = Array.isArray(request.objectKeys) ? request.objectKeys.slice().sort() : [];
    context.setBody(JSON.stringify({
      ok: true,
      operation: "listWindow",
      window: {
        schemaVersion: 1,
        windowStartMs: request.windowStartMs,
        windowEndMs: request.windowEndMs,
        matchingKeys: keys,
        matchCount: keys.length
      }
    }));
  });
