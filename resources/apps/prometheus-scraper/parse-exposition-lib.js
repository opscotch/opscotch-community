// Shared exposition parser (included via copy in resources that need it — Opscotch
// @opscotch-include paths resolve from resource roots; this file is also inlined
// by parse-exposition.js and scrape-results-processor.js for testkit).
function parsePrometheusExposition(text, fallbackTimestampMs) {
  var samples = [];
  var raw = text == null ? "" : String(text);
  var lines = raw.split(/\r?\n/);
  var fallback = fallbackTimestampMs != null && isFinite(Number(fallbackTimestampMs))
    ? Math.floor(Number(fallbackTimestampMs))
    : Date.now();

  for (var i = 0; i < lines.length; i += 1) {
    var line = String(lines[i] || "").trim();
    if (line.length === 0 || line.charAt(0) === "#") continue;

    var match = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{[^}]*\})?\s+([^\s]+)(?:\s+(\d+))?$/);
    if (!match) continue;

    var name = match[1];
    var labelsRaw = match[2];
    var valueRaw = match[3];
    var tsRaw = match[4];
    var value = Number(valueRaw);
    if (!isFinite(value)) continue;

    var labels = {};
    if (labelsRaw && labelsRaw.length > 2) {
      var inner = labelsRaw.substring(1, labelsRaw.length - 1);
      var parts = inner.split(",");
      for (var p = 0; p < parts.length; p += 1) {
        var pair = parts[p].trim();
        if (!pair) continue;
        var eq = pair.indexOf("=");
        if (eq <= 0) continue;
        var key = pair.substring(0, eq).trim();
        var val = pair.substring(eq + 1).trim();
        if (val.charAt(0) === "\"" && val.charAt(val.length - 1) === "\"") {
          val = val.substring(1, val.length - 1).replace(/\\"/g, "\"").replace(/\\\\/g, "\\");
        }
        labels[key] = val;
      }
    }

    var timestampMs = fallback;
    if (tsRaw != null && String(tsRaw).length > 0) {
      var tsNum = Number(tsRaw);
      if (isFinite(tsNum)) {
        // Prometheus timestamps are ms when large; seconds if small.
        timestampMs = Math.floor(tsNum < 1e12 ? tsNum * 1000 : tsNum);
      }
    }

    samples.push({
      name: name,
      labels: labels,
      value: value,
      timestampMs: timestampMs
    });
  }

  return samples;
}
