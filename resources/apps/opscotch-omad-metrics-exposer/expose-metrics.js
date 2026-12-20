doc
  .description("Read-only GET /_metrics: list stored OMAD metric-store fragments, select them with listWindow, decode each fragment, and emit the latest sample per series as Prometheus text.")
  .asUserErrors()
  .dataSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      fileAccessId: {
        type: "string",
        minLength: 1,
        description: "Bootstrap allowFileAccess id with READ and LIST on the metric-store work directory."
      },
      storeAccessId: {
        type: "string",
        minLength: 1,
        description: "Deployment access id used to call metric-store list-window and decode-fragment."
      },
      listWindowStepId: { type: "string", minLength: 1 },
      decodeStepId: { type: "string", minLength: 1 },
      metricsRoot: {
        type: "string",
        minLength: 1,
        description: "Fragment root relative to the file access directory. Default metrics."
      }
    }
  })
  .run(function () {
    var LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
    // Agreed omad-ui polling contract: stored OMAD names, including '.', stay unchanged.
    var METRIC_NAME = /^[a-zA-Z_:][a-zA-Z0-9_:.-]*$/;
    var EMPTY_BODY = "# omad metric store has no samples\n";
    var PARTITION = /(?:^|\/)year=(\d{4})\/month=(\d{2})\/day=(\d{2})(?:\/|$)/;

    function fail(message) {
      throw new Error(message);
    }

    function dataString(key, fallback) {
      try {
        var value = context.getData(key);
        if (value != null && String(value).length > 0) return String(value);
      } catch (error) {
        // unset
      }
      return fallback;
    }

    function parseList(raw, path) {
      if (raw == null || raw === "") return [];
      if (Array.isArray(raw)) return raw;
      try {
        var parsed = JSON.parse(String(raw));
        return Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        fail("unable to parse directory listing for " + path);
      }
    }

    function listEntries(files, path) {
      var raw;
      try {
        raw = files.list(path);
      } catch (error) {
        return [];
      }
      return parseList(raw, path);
    }

    function discoverObjectKeys(files, root) {
      var keys = [];
      var seen = {};

      function addKey(objectKey) {
        if (!/\.parquet$/i.test(objectKey) || seen[objectKey]) return;
        if (!PARTITION.test(objectKey)) return;
        seen[objectKey] = true;
        keys.push(objectKey);
      }

      function walk(dir) {
        var entries = listEntries(files, dir);
        for (var i = 0; i < entries.length; i += 1) {
          var entry = entries[i] || {};
          var name = String(entry.name || "");
          if (!name) continue;
          if (name.indexOf("/") >= 0) {
            addKey(name.charAt(0) === "/" ? name.slice(1) : name);
            continue;
          }
          var child = dir + "/" + name;
          if (entry.type === "FILE" || /\.parquet$/i.test(name)) {
            addKey(child);
            continue;
          }
          if (entry.type === "DIRECTORY" || entry.type == null) walk(child);
        }
      }

      walk(root);
      keys.sort();
      return keys;
    }

    function partitionBounds(objectKey) {
      var match = String(objectKey).match(PARTITION);
      if (!match) return null;
      var startMs = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0);
      return { startMs: startMs, endMs: startMs + 86400000 };
    }

    function windowForKeys(objectKeys) {
      var startMs = null;
      var endMs = null;
      for (var i = 0; i < objectKeys.length; i += 1) {
        var bounds = partitionBounds(objectKeys[i]);
        if (!bounds) continue;
        if (startMs == null || bounds.startMs < startMs) startMs = bounds.startMs;
        if (endMs == null || bounds.endMs > endMs) endMs = bounds.endMs;
      }
      if (startMs == null || endMs == null || endMs <= startMs) {
        fail("stored fragment keys have no day partition");
      }
      return { windowStartMs: startMs, windowEndMs: endMs };
    }

    function callStore(accessId, stepId, payload) {
      var result = context.sendToStep(accessId, stepId, JSON.stringify(payload));
      if (result.isErrored()) {
        fail(stepId + ": " + (result.getFirstError(result.getAllErrors()) || "call failed"));
      }
      var body = JSON.parse(result.getBody() || "{}");
      if (!body.ok) fail(stepId + " returned an unsuccessful body");
      return body;
    }

    function payloadFromReader(files, objectKey) {
      var reader = files.reader(objectKey);
      if (reader == null || typeof reader.readAll !== "function") {
        fail("unable to open fragment reader for " + objectKey);
      }
      var raw = reader.readAll();
      if (raw == null || raw === "") fail("empty fragment " + objectKey);
      var bytes = context.bytes();
      var handle = raw;
      var created = false;
      var payloadBase64;
      try {
        payloadBase64 = bytes.binaryToBase64(handle);
      } catch (error) {
        handle = bytes.createFromString(String(raw));
        created = true;
        payloadBase64 = bytes.binaryToBase64(handle);
      }
      var digest = bytes.sha256(handle);
      var checksumHex = bytes.binaryToHex(digest).toLowerCase();
      bytes.release(created ? [handle, digest] : [digest]);
      if (!created) bytes.release([handle]);
      return { payloadBase64: payloadBase64, checksumHex: checksumHex };
    }

    function decodeRows(files, accessId, decodeStepId, objectKey) {
      var payload = payloadFromReader(files, objectKey);
      var body = callStore(accessId, decodeStepId, {
        operation: "decodeFragment",
        fragment: {
          schemaVersion: 1,
          format: "parquet",
          codec: "parquet",
          checksumAlgorithm: "sha256",
          checksumHex: payload.checksumHex,
          payloadBase64: payload.payloadBase64,
          objectKey: objectKey
        }
      });
      if (!body.decoded || !Array.isArray(body.decoded.rows)) {
        fail("decodeFragment returned no rows for " + objectKey);
      }
      return body.decoded.rows;
    }

    function asText(value) {
      if (value == null) return "";
      if (typeof value === "string") {
        if (/^(?:\d{1,3},)+\d{1,3}$/.test(value)) {
          var codes = value.split(",");
          var chars = [];
          for (var i = 0; i < codes.length; i += 1) {
            var code = Number(codes[i]);
            if (code > 255) return value;
            chars.push(String.fromCharCode(code));
          }
          return chars.join("");
        }
        return value;
      }
      if (Array.isArray(value)) {
        var out = [];
        for (var a = 0; a < value.length; a += 1) {
          var item = Number(value[a]);
          if (!isFinite(item) || item < 0 || item > 255) return String(value);
          out.push(String.fromCharCode(item));
        }
        return out.join("");
      }
      try {
        return context.bytes().toString(value);
      } catch (error) {
        return String(value);
      }
    }

    function parseMetadata(raw) {
      if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
      var text = asText(raw);
      if (text === "") return {};
      try {
        var parsed = JSON.parse(text);
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      } catch (error) {
        return {};
      }
    }

    function labelValue(value) {
      if (typeof value === "string") return value;
      if (typeof value === "number" && isFinite(value)) return String(value);
      if (typeof value === "boolean") return value ? "true" : "false";
      return null;
    }

    function escapeLabel(value) {
      return String(value).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, "\\\"");
    }

    function labelsFor(row) {
      var labels = {};
      var metadata = parseMetadata(row.metadata);
      Object.keys(metadata).forEach(function (key) {
        if (!LABEL_NAME.test(key)) return;
        var value = labelValue(metadata[key]);
        if (value == null) return;
        labels[key] = value;
      });
      var seriesId = asText(row.series_id);
      if (seriesId.length > 0) {
        labels.series_id = seriesId;
      }
      return labels;
    }

    function renderSample(row) {
      var name = asText(row.metric_name);
      if (!METRIC_NAME.test(name)) {
        fail("stored metric name cannot be exposed without renaming: " + name);
      }
      var value = typeof row.value === "number" ? row.value : Number(row.value);
      if (!isFinite(value)) fail("stored metric value is not finite for " + name);
      var ts = typeof row.ts === "number" ? row.ts : Number(row.ts);
      if (!isFinite(ts) || Math.floor(ts) !== ts || ts < 0 || ts > 9007199254740991) {
        fail("stored metric timestamp is not a millisecond safe integer for " + name);
      }
      var labels = labelsFor(row);
      var keys = Object.keys(labels).sort();
      var rendered = "";
      if (keys.length > 0) {
        rendered = "{" + keys.map(function (key) {
          return key + "=\"" + escapeLabel(labels[key]) + "\"";
        }).join(",") + "}";
      }
      return name + rendered + " " + String(value) + " " + String(ts);
    }

    function latestBySeries(rows) {
      var latest = {};
      var order = [];
      for (var i = 0; i < rows.length; i += 1) {
        var row = rows[i];
        if (!row) continue;
        var seriesId = asText(row.series_id);
        if (!seriesId) seriesId = asText(row.metric_name) + "\n" + asText(row.metadata);
        var ts = typeof row.ts === "number" ? row.ts : Number(row.ts);
        var previous = latest[seriesId];
        if (!previous) order.push(seriesId);
        if (!previous || ts >= previous.ts) {
          latest[seriesId] = { ts: ts, row: row };
        }
      }
      return order.map(function (seriesId) { return latest[seriesId].row; });
    }

    function finish(body) {
      context.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
      context.setHeader("Access-Control-Allow-Origin", "*");
      context.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      context.setHeader("Access-Control-Allow-Headers", "Accept");
      context.setProperty("status_code", "200");
      context.setBody(body);
    }

    var fileAccessId = dataString("fileAccessId", "metric-store-data");
    var storeAccessId = dataString("storeAccessId", "metric-store-read");
    var listWindowStepId = dataString("listWindowStepId", "list-window");
    var decodeStepId = dataString("decodeStepId", "decode-fragment");
    var metricsRoot = dataString("metricsRoot", "metrics");
    var files = context.files(fileAccessId);
    var objectKeys = discoverObjectKeys(files, metricsRoot);

    if (objectKeys.length === 0) {
      finish(EMPTY_BODY);
      return;
    }

    var window = windowForKeys(objectKeys);
    var listed = callStore(storeAccessId, listWindowStepId, {
      operation: "listWindow",
      windowStartMs: window.windowStartMs,
      windowEndMs: window.windowEndMs,
      objectKeys: objectKeys
    });
    var matchingKeys = listed.window && Array.isArray(listed.window.matchingKeys)
      ? listed.window.matchingKeys
      : null;
    if (!matchingKeys) fail("listWindow returned no matchingKeys");

    var rows = [];
    for (var k = 0; k < matchingKeys.length; k += 1) {
      var decoded = decodeRows(files, storeAccessId, decodeStepId, matchingKeys[k]);
      for (var r = 0; r < decoded.length; r += 1) rows.push(decoded[r]);
    }

    var latest = latestBySeries(rows);
    if (latest.length === 0) {
      finish(EMPTY_BODY);
      return;
    }

    var lines = latest.map(renderSample);
    lines.sort();
    finish(lines.join("\n") + "\n");
  });
