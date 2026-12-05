doc
  .description("Build GET URL for one scrape target using bootstrap host-ref.")
  .asUserErrors()
  .inSchema({
    type: "object",
    required: ["hostRef"],
    additionalProperties: true,
    properties: {
      id: { type: "string" },
      hostRef: { type: "string", minLength: 1 },
      path: { type: "string" },
      scrapeKind: { type: "string" }
    }
  })
  .run(function () {
    var target = JSON.parse(context.getBody() || "{}");
    var hostRef = String(target.hostRef || "").trim();
    if (!hostRef) throw new Error("hostRef is required");
    var path = target.path != null && String(target.path).length > 0 ? String(target.path) : "/metrics";
    if (path.charAt(0) !== "/") path = "/" + path;

    context.setHttpMethod("GET");
    context.setUrl(hostRef, path);
    context.setHeader("Accept", "text/plain; version=0.0.4, application/openmetrics-text; version=1.0.0; charset=utf-8, */*");
    context.setProperty("prom_scrape_target", JSON.stringify({
      id: target.id != null ? String(target.id) : hostRef,
      hostRef: hostRef,
      path: path,
      scrapeKind: target.scrapeKind != null ? String(target.scrapeKind) : "exposition"
    }));
  });
