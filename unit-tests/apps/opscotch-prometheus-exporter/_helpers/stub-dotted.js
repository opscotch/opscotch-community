doc
  .description("Test sample source with a dotted metric name.")
  .run(function () {
    context.setBody(JSON.stringify({
      ok: true,
      samples: [
        { name: "cpu.utilisation", value: 12.5, timestampMs: 1700000100000, labels: { host: "web-1" } }
      ]
    }));
  });
