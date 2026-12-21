// @opscotch-include "apps/opscotch-metricbeat-omad-mapper/libs/bootstrap-data.js"
doc
  .description("Map an elasticbeat-receiver fan-out envelope (or explain a Beat doc) into OMAD observations using bootstrap interest rules and omad annotations.")
  .asUserErrors()
  .inSchema({
    type: "object",
    description: "Elasticbeat fan-out / explain inbound. Beat document contents are not guaranteed — properties document what we code to; nothing is required so Beats traffic is not schema-rejected.",
    additionalProperties: true,
    properties: {
      source: { type: "string", description: "Fan-out source (elasticbeat-receiver)." },
      opType: { type: "string", description: "Bulk op type (index, create, …)." },
      doc: { type: "object", description: "Raw Metricbeat/ECS document to map." },
      receivedAt: { type: "number", description: "Receiver timestamp ms." },
      index: { type: ["string", "null"], description: "Beat target index name." },
      id: { type: ["string", "null"], description: "Document id when present." },
      rawAction: { type: "object", description: "Original bulk action line." },
      operation: { type: "string", description: "Omit or map for fan-out; explain for dry-run." },
      envelope: {
        type: "object",
        description: "Optional wrapper when operation is explain.",
        additionalProperties: true,
        properties: {
          source: { type: "string" },
          receivedAt: { type: "number" },
          opType: { type: "string" },
          id: { type: ["string", "null"] },
          doc: { type: "object" }
        }
      }
    }
  })
  .dataSchema({
    type: "object",
    required: ["interest"],
    additionalProperties: true,
    properties: {
      producer: { type: "string", minLength: 1 },
      dropUnmatched: { type: "boolean" },
      deploymentIdFrom: { type: "string", minLength: 1 },
      defaultDeploymentId: { type: "string", minLength: 1 },
      timestampFrom: { type: "string", minLength: 1 },
      interest: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "match", "valueFrom", "metricName"],
          additionalProperties: true,
          properties: {
            id: { type: "string", minLength: 1 },
            match: {
              type: "object",
              minProperties: 1,
              additionalProperties: true,
              description: "Dotted-path equality predicates against the Beat doc."
            },
            valueFrom: { type: "string", minLength: 1 },
            scale: { type: "number" },
            metricName: { type: "string", minLength: 1 },
            metadataFrom: { type: "object", additionalProperties: { type: "string" } },
            omad: {
              type: "object",
              additionalProperties: true,
              properties: {
                profile: { type: "string" },
                enabledDetectors: { type: "array", items: { type: "string" } },
                policyVersion: { type: "string" }
              }
            }
          }
        }
      },
      profiles: { type: "object", additionalProperties: { type: "object" } }
    }
  })
  .outSchema({
    type: "object",
    required: ["ok", "operation", "matched", "dropped", "observationCount", "observations", "hits"],
    additionalProperties: false,
    properties: {
      ok: { type: "boolean" },
      operation: { type: "string", enum: ["map", "explain"] },
      matched: { type: "boolean" },
      dropped: { type: "boolean" },
      observationCount: { type: "integer", minimum: 0 },
      observations: {
        type: "array",
        items: {
          type: "object",
          required: ["timestampMs", "metricName", "value", "deploymentId"],
          additionalProperties: true,
          properties: {
            timestampMs: { type: "integer" },
            metricName: { type: "string", minLength: 1 },
            value: { type: "number" },
            deploymentId: { type: "string", minLength: 1 },
            metadata: { type: "object" },
            producer: { type: "string" }
          }
        }
      },
      hits: {
        type: "array",
        items: {
          type: "object",
          required: ["interestId", "matched"],
          additionalProperties: true,
          properties: {
            interestId: { type: "string" },
            matched: { type: "boolean" },
            metricName: { type: "string" },
            value: { type: "number" },
            skipped: { type: "string" },
            valueFrom: { type: "string" },
            omad: { type: "object" }
          }
        }
      },
      batch: {
        type: ["object", "null"],
        additionalProperties: false,
        required: ["schemaVersion", "producer", "observations"],
        properties: {
          schemaVersion: { type: "integer" },
          producer: { type: "string", minLength: 1 },
          batchId: { type: ["string", "null"] },
          observations: { type: "array" }
        }
      }
    }
  })
  .run(function () {
    function fail(message) {
      throw new Error(message);
    }

    function emitAccepted(count) {
      try {
        if (typeof context.sendMetric === "function") {
          context.sendMetric("metricbeat_omad_mapper.accepted", count != null ? Number(count) : 1);
          context.sendMetric("metricbeat_omad_mapper.map.accepted", count != null ? Number(count) : 1);
        }
      } catch (error) { /* metrics must not fail mapping */ }
    }

    function emitRejected(reason) {
      try {
        if (typeof context.sendMetric === "function") {
          context.sendMetric("metricbeat_omad_mapper.rejected", 1);
          context.sendMetric("metricbeat_omad_mapper.map.rejected", 1);
          if (reason) context.sendMetric("metricbeat_omad_mapper.map.rejected." + reason, 1);
        }
      } catch (error) { /* metrics must not fail mapping */ }
    }

    function loadConfig() {
      var raw = context.getData();
      var parsed = {};
      if (raw != null && String(raw).length > 0) {
        try {
          parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
        } catch (error) {
          fail("bootstrap data must be JSON: " + error.message);
        }
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        fail("bootstrap data must be an object");
      }
      return parsed;
    }

    function pathGet(root, pathExpr) {
      if (pathExpr == null || String(pathExpr).length === 0) return undefined;
      var parts = String(pathExpr).split(".");
      var cur = root;
      for (var i = 0; i < parts.length; i += 1) {
        if (cur == null || typeof cur !== "object") return undefined;
        cur = cur[parts[i]];
      }
      return cur;
    }

    function pathEquals(root, pathExpr, expected) {
      var actual = pathGet(root, pathExpr);
      if (actual == null && expected == null) return true;
      return String(actual) === String(expected);
    }

    function ruleMatches(doc, match) {
      if (!match || typeof match !== "object" || Array.isArray(match)) return false;
      var keys = Object.keys(match);
      if (keys.length === 0) return false;
      for (var i = 0; i < keys.length; i += 1) {
        if (!pathEquals(doc, keys[i], match[keys[i]])) return false;
      }
      return true;
    }

    function renderTemplate(template, doc) {
      return String(template).replace(/\$\{([^}]+)\}/g, function (_m, expr) {
        var value = pathGet(doc, String(expr).trim());
        if (value == null) fail("metricName template unresolved: ${" + expr + "}");
        return String(value);
      });
    }

    function toTimestampMs(value, fallbackMs) {
      if (value == null || value === "") return fallbackMs;
      if (typeof value === "number" && isFinite(value)) {
        return Math.floor(value < 1e12 ? value * 1000 : value);
      }
      var parsed = Date.parse(String(value));
      if (!isFinite(parsed)) fail("timestampFrom did not parse to a time: " + value);
      return parsed;
    }

    function buildMetadata(doc, rule, config) {
      var metadata = {};
      var metadataFrom = rule.metadataFrom || {};
      Object.keys(metadataFrom).forEach(function (key) {
        var value = pathGet(doc, metadataFrom[key]);
        if (value != null && value !== "") metadata[key] = value;
      });

      var omad = rule.omad && typeof rule.omad === "object" ? Object.assign({}, rule.omad) : {};
      omad.interestId = rule.id;
      if (omad.profile != null && config.profiles && config.profiles[omad.profile]) {
        omad.profileDefaults = config.profiles[omad.profile];
      }
      omad.source = {
        module: pathGet(doc, "event.module") != null ? pathGet(doc, "event.module") : pathGet(doc, "metricset.module"),
        dataset: pathGet(doc, "event.dataset"),
        metricset: pathGet(doc, "metricset.name"),
        beat: pathGet(doc, "agent.type") != null ? pathGet(doc, "agent.type") : "metricbeat"
      };
      metadata.omad = omad;
      return metadata;
    }

    function mapDoc(doc, envelope, config, explain) {
      var interest = Array.isArray(config.interest) ? config.interest : [];
      var hits = [];
      var observations = [];
      var receivedAt = envelope && envelope.receivedAt != null ? Number(envelope.receivedAt) : context.getTimestamp();
      if (!isFinite(receivedAt)) receivedAt = Date.now();

      var deploymentIdFallback = config.defaultDeploymentId != null
        ? String(config.defaultDeploymentId)
        : null;
      var deploymentIdFrom = config.deploymentIdFrom || "host.name";
      var deploymentId = pathGet(doc, deploymentIdFrom);
      if (deploymentId == null || String(deploymentId).length === 0) deploymentId = deploymentIdFallback;
      if (deploymentId == null || String(deploymentId).length === 0) {
        fail("deploymentId missing (set deploymentIdFrom path or defaultDeploymentId)");
      }

      var timestampFrom = config.timestampFrom || "@timestamp";
      var timestampMs = toTimestampMs(pathGet(doc, timestampFrom), Math.floor(receivedAt));

      for (var i = 0; i < interest.length; i += 1) {
        var rule = interest[i];
        if (!rule || typeof rule !== "object") continue;
        if (!ruleMatches(doc, rule.match)) continue;

        var rawValue = pathGet(doc, rule.valueFrom);
        var value = typeof rawValue === "number" ? rawValue : Number(rawValue);
        if (!isFinite(value)) {
          hits.push({ interestId: rule.id, matched: true, skipped: "non_finite_value", valueFrom: rule.valueFrom });
          continue;
        }
        if (rule.scale != null) {
          var scale = Number(rule.scale);
          if (!isFinite(scale)) fail("interest " + rule.id + " scale must be finite");
          value = value * scale;
        }
        // Avoid binary float noise from common Beat 0–1 norms * scale.
        value = Math.round(value * 1e12) / 1e12;

        var metricName = renderTemplate(rule.metricName, doc).replace(/[^A-Za-z0-9_.:-]/g, "_");
        if (!/^[A-Za-z][A-Za-z0-9_.:-]{0,255}$/.test(metricName)) {
          fail("interest " + rule.id + " metricName is not storable: " + metricName);
        }
        var observation = {
          timestampMs: timestampMs,
          metricName: metricName,
          value: value,
          deploymentId: String(deploymentId),
          metadata: buildMetadata(doc, rule, config)
        };
        observations.push(observation);
        hits.push({
          interestId: rule.id,
          matched: true,
          metricName: metricName,
          value: value,
          omad: observation.metadata.omad
        });
      }

      return {
        hits: hits,
        observations: observations,
        matched: observations.length > 0,
        dropped: observations.length === 0,
        deploymentId: String(deploymentId),
        timestampMs: timestampMs,
        receivedAt: Math.floor(receivedAt)
      };
    }

    var request = JSON.parse(context.getBody() || "{}");
    var config = loadConfig();
    var dropUnmatched = config.dropUnmatched !== false;
    var producer = config.producer != null ? String(config.producer) : "metricbeat-omad-mapper";
    var operation = request.operation != null ? String(request.operation) : "map";

    var envelope;
    var doc;
    if (operation === "explain") {
      doc = request.doc;
      if (doc == null && request.envelope && request.envelope.doc != null) doc = request.envelope.doc;
      if (doc == null || typeof doc !== "object" || Array.isArray(doc)) {
        emitRejected("invalid_inbound");
        fail("explain requires doc object");
      }
      envelope = request.envelope || { receivedAt: context.getTimestamp(), source: "explain" };
    } else {
      envelope = request;
      doc = envelope.doc;
      if (doc == null || typeof doc !== "object" || Array.isArray(doc)) {
        emitRejected("invalid_inbound");
        fail("fan-out envelope requires doc object");
      }
    }

    var mapped = mapDoc(doc, envelope, config, operation === "explain");

    if (operation === "explain") {
      context.removeAllHeaders();
      context.setBody(JSON.stringify({
        ok: true,
        operation: "explain",
        matched: mapped.matched,
        dropped: mapped.dropped,
        observationCount: mapped.observations.length,
        hits: mapped.hits,
        observations: mapped.observations
      }));
      return;
    }

    if (!mapped.matched) {
      emitRejected("unmatched");
      if (!dropUnmatched) {
        fail("no interest rules matched Beat document");
      }
      context.removeAllHeaders();
      context.setBody(JSON.stringify({
        ok: true,
        operation: "map",
        matched: false,
        dropped: true,
        observationCount: 0,
        observations: [],
        hits: mapped.hits,
        batch: null
      }));
      return;
    }

    var batchId = "beat-" + mapped.receivedAt + "-" + (envelope.id != null ? String(envelope.id) : "doc");
    var batch = {
      schemaVersion: 1,
      producer: producer,
      batchId: batchId,
      observations: mapped.observations
    };

    emitAccepted(mapped.observations.length);
    context.removeAllHeaders();
    context.setBody(JSON.stringify({
      ok: true,
      operation: "map",
      matched: true,
      dropped: false,
      observationCount: mapped.observations.length,
      observations: mapped.observations,
      hits: mapped.hits,
      batch: batch
    }));
  });
