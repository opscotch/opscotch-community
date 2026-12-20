doc
  .description("Test sample source with one Prometheus sample.")
  .run(function () {
    context.setBody(JSON.stringify({
      ok: true,
      samples: [
        { name: "queue_depth", value: 4.5, timestampMs: 1700000100000, labels: { queue: "jobs" } }
      ]
    }));
  });
