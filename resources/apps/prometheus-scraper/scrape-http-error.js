doc
  .description("Record scrape HTTP failures (including auth) and surface a user/system error.")
  .dataSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      authError: { type: "boolean" }
    }
  })
  .run(function () {
    var authError = context.getData("authError") === true || context.getData("authError") === "true";
    context.sendMetric("prometheus_scraper.scrape.errors", 1);
    if (authError) {
      context.sendMetric("prometheus_scraper.scrape.auth_errors", 1);
    }
    var status = context.getHttpResponseCode ? context.getHttpResponseCode() : null;
    var message = "prometheus scrape HTTP error"
      + (status != null ? (" status=" + status) : "")
      + (authError ? " (auth)" : "");
    context.addSystemError(message);
  });
