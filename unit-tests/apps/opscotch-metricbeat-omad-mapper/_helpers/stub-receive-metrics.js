doc
  .description("Test stub for metric-store receive-metrics.")
  .run(function () {
    var batch = JSON.parse(context.getBody() || "{}");
    context.setBody(JSON.stringify({
      ok: true,
      ack: true,
      writeCount: Array.isArray(batch.observations) ? batch.observations.length : 0,
      batchId: batch.batchId || null
    }));
  });
