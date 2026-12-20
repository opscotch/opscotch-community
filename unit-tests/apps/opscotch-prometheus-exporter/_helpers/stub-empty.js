doc
  .description("Test sample source with no samples.")
  .run(function () {
    context.setBody(JSON.stringify({ ok: true, samples: [] }));
  });
