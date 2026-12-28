doc
    .description("Keep the previous zip when the remote GET fails.")
    .run(function () {
        context.sendMetric("http_file_sync.errors", 1);
        context.addUserError("zip download failed");
    });
