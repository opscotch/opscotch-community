// @opscotch-include "apps/opscotch-metricbeat-omad-mapper/libs/bootstrap-data.js"
doc
  .description("Forward a metric-store observation batch produced by map-beat-event to metric-store/receive-metrics.")
  .asUserErrors()
  .inSchema({
    description: "OMAD-internal contract: map-beat-event result, or a bare metric-store observation batch.",
    oneOf: [
      {
        type: "object",
        description: "Full map-beat-event result.",
        required: ["ok", "operation", "matched", "dropped", "observationCount", "observations", "hits", "batch"],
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
          hits: { type: "array" },
          batch: {
            anyOf: [
              { type: "null" },
              {
                type: "object",
                additionalProperties: false,
                required: ["schemaVersion", "producer", "observations"],
                properties: {
                  schemaVersion: { type: "integer", const: 1 },
                  producer: { type: "string", minLength: 1 },
                  batchId: { type: ["string", "null"] },
                  observations: { type: "array" }
                }
              }
            ]
          }
        }
      },
      {
        type: "object",
        description: "Bare metric-store observation batch.",
        required: ["schemaVersion", "observations"],
        additionalProperties: false,
        properties: {
          schemaVersion: { type: "integer", const: 1 },
          producer: { type: "string", minLength: 1 },
          batchId: { type: ["string", "null"] },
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
          }
        }
      }
    ]
  })
  .dataSchema({
    type: "object",
    additionalProperties: true,
    properties: {
      storeAccessId: { type: "string", minLength: 1 },
      storeStepId: { type: "string", minLength: 1 }
    }
  })
  .outSchema({
    type: "object",
    required: ["ok", "forwarded", "skipped"],
    additionalProperties: false,
    properties: {
      ok: { type: "boolean" },
      forwarded: { type: "boolean" },
      skipped: { type: "boolean" },
      reason: { type: "string", enum: ["unmatched", "empty_batch"] },
      store: { type: "object", additionalProperties: true },
      batch: {
        type: ["object", "null"],
        additionalProperties: false,
        properties: {
          producer: { type: "string" },
          batchId: { type: ["string", "null"] },
          observationCount: { type: "integer", minimum: 0 }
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
          context.sendMetric("metricbeat_omad_mapper.forward.accepted", count != null ? Number(count) : 1);
        }
      } catch (error) { /* metrics must not fail forward */ }
    }

    function emitRejected(reason) {
      try {
        if (typeof context.sendMetric === "function") {
          context.sendMetric("metricbeat_omad_mapper.rejected", 1);
          context.sendMetric("metricbeat_omad_mapper.forward.rejected", 1);
          if (reason) context.sendMetric("metricbeat_omad_mapper.forward.rejected." + reason, 1);
        }
      } catch (error) { /* metrics must not fail forward */ }
    }

    var body = JSON.parse(context.getBody() || "{}");
    var batch = body.batch;
    if (batch == null && Array.isArray(body.observations)) {
      batch = {
        schemaVersion: body.schemaVersion != null ? body.schemaVersion : 1,
        producer: body.producer != null ? String(body.producer) : "metricbeat-omad-mapper",
        batchId: body.batchId != null ? body.batchId : null,
        observations: body.observations
      };
    }

    if (!batch || !Array.isArray(batch.observations) || batch.observations.length === 0) {
      emitRejected(body.dropped ? "unmatched" : "empty_batch");
      context.removeAllHeaders();
      context.setBody(JSON.stringify({
        ok: true,
        forwarded: false,
        skipped: true,
        reason: body.dropped ? "unmatched" : "empty_batch",
        batch: null
      }));
      return;
    }

    var storeAccessId = dataString("storeAccessId", "metric-store-worker");
    var storeStepId = dataString("storeStepId", "receive-metrics");
    var storeState = context.sendToStep(storeAccessId, storeStepId, JSON.stringify(batch));
    if (storeState.isErrored()) {
      emitRejected("store_error");
      fail(storeState.getFirstError(storeState.getAllErrors()) || "metric-store receive-metrics failed");
    }
    var storeBodyRaw = storeState.getBody();
    if (storeBodyRaw == null || String(storeBodyRaw).length === 0) {
      emitRejected("store_error");
      fail("metric-store receive-metrics returned empty body");
    }
    var storeBody = JSON.parse(storeBodyRaw);

    emitAccepted(batch.observations.length);
    context.removeAllHeaders();
    context.setBody(JSON.stringify({
      ok: true,
      forwarded: true,
      skipped: false,
      batch: {
        producer: batch.producer,
        batchId: batch.batchId,
        observationCount: batch.observations.length
      },
      store: storeBody
    }));
  });
