// @opscotch-include "apps/opscotch-metricbeat-omad-mapper/libs/bootstrap-data.js"
doc
  .description("Receive elasticbeat-receiver fan-out, map interested Metricbeat docs to OMAD observations, forward to metric-store when matched.")
  .asUserErrors()
  .inSchema({
    type: "object",
    description: "Elasticbeat fan-out inbound. Beat document contents are not guaranteed — properties document what we code to; nothing is required so Beats traffic is not schema-rejected.",
    additionalProperties: true,
    properties: {
      source: { type: "string", description: "Fan-out source (elasticbeat-receiver)." },
      opType: { type: "string", description: "Bulk op type (index, create, …)." },
      doc: { type: "object", description: "Raw Metricbeat/ECS document.", additionalProperties: true },
      receivedAt: { type: "number", description: "Receiver timestamp ms." },
      index: { type: ["string", "null"] },
      id: { type: ["string", "null"] },
      rawAction: { type: "object", additionalProperties: true }
    }
  })
  .dataSchema({
    type: "object",
    required: ["interest"],
    additionalProperties: true,
    properties: {
      storeAccessId: { type: "string", minLength: 1 },
      storeStepId: { type: "string", minLength: 1 },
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
            match: { type: "object", minProperties: 1, additionalProperties: true },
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
    required: ["ok", "matched", "forwarded", "dropped", "observationCount"],
    additionalProperties: false,
    properties: {
      ok: { type: "boolean" },
      matched: { type: "boolean" },
      forwarded: { type: "boolean" },
      dropped: { type: "boolean" },
      observationCount: { type: "integer", minimum: 0 },
      hits: { type: "array" },
      batch: {
        type: "object",
        additionalProperties: false,
        properties: {
          producer: { type: "string" },
          batchId: { type: ["string", "null"] },
          observationCount: { type: "integer", minimum: 0 }
        }
      },
      store: { type: "object", additionalProperties: true }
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
          context.sendMetric("metricbeat_omad_mapper.receive.accepted", count != null ? Number(count) : 1);
        }
      } catch (error) { /* metrics must not fail receive */ }
    }

    function emitRejected(reason) {
      try {
        if (typeof context.sendMetric === "function") {
          context.sendMetric("metricbeat_omad_mapper.rejected", 1);
          context.sendMetric("metricbeat_omad_mapper.receive.rejected", 1);
          if (reason) context.sendMetric("metricbeat_omad_mapper.receive.rejected." + reason, 1);
        }
      } catch (error) { /* metrics must not fail receive */ }
    }

    function parseSiblingBody(state, label) {
      var raw = state.getBody();
      if (raw == null || String(raw).length === 0) {
        fail(label + " returned empty body");
      }
      return JSON.parse(raw);
    }

    var mapState = context.sendToStep("map-beat-event", context.getBody());
    if (mapState.isErrored()) {
      emitRejected("map_error");
      fail(mapState.getFirstError(mapState.getAllErrors()) || "map-beat-event failed");
    }
    var mapped = parseSiblingBody(mapState, "map-beat-event");
    if (!mapped.ok) {
      emitRejected("map_error");
      fail("map-beat-event returned not ok");
    }

    if (!mapped.matched || !mapped.batch) {
      emitRejected("unmatched");
      context.removeAllHeaders();
      context.setBody(JSON.stringify({
        ok: true,
        matched: false,
        forwarded: false,
        dropped: true,
        observationCount: 0,
        hits: Array.isArray(mapped.hits) ? mapped.hits : []
      }));
      return;
    }

    var forwardState = context.sendToStep("forward-observations", JSON.stringify(mapped));
    if (forwardState.isErrored()) {
      emitRejected("forward_error");
      fail(forwardState.getFirstError(forwardState.getAllErrors()) || "forward-observations failed");
    }
    var forwarded = parseSiblingBody(forwardState, "forward-observations");

    emitAccepted(mapped.observationCount);
    context.removeAllHeaders();
    context.setBody(JSON.stringify({
      ok: true,
      matched: true,
      forwarded: !!forwarded.forwarded,
      dropped: false,
      observationCount: mapped.observationCount,
      hits: mapped.hits,
      batch: forwarded.batch || {
        producer: mapped.batch.producer,
        batchId: mapped.batch.batchId,
        observationCount: mapped.observationCount
      },
      store: forwarded.store
    }));
  });
