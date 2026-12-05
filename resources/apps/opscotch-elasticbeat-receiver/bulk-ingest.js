doc
    .description("Parses Elasticsearch bulk NDJSON, returns successful bulk items, and asynchronously fans documents to configured Opscotch targets")
    .dataSchema({
        type: "object",
        properties: {
            debug_log: {},
            fanoutTargets: {
                type: "array",
                items: {
                    type: "object",
                    required: ["deploymentAccessId", "stepId"],
                    properties: {
                        deploymentAccessId: { type: "string" },
                        stepId: { type: "string" }
                    }
                }
            }
        }
    })
    .run(() => {
        function log(message) {
            if (context.getData("debug_log") === true || context.getData("debug_log") === "true") {
                console.log(message);
            }
        }

        function actionMeta(actionLine) {
            if (actionLine == null || typeof actionLine !== "object" || Array.isArray(actionLine)) {
                return null;
            }
            var keys = Object.keys(actionLine);
            if (keys.length === 0) {
                return null;
            }
            var opType = keys[0];
            var meta = actionLine[opType];
            if (meta == null || typeof meta !== "object") {
                meta = {};
            }
            return {
                opType: String(opType),
                index: meta._index == null ? null : String(meta._index),
                id: meta._id == null ? null : String(meta._id),
                rawAction: actionLine
            };
        }

        function successItem(opType, indexName, id) {
            var body = {
                _index: indexName == null ? "unknown" : indexName,
                _id: id == null ? "auto-" + String(Math.floor(Math.random() * 1000000000)) : id,
                _version: 1,
                result: opType === "delete" ? "deleted" : "created",
                status: opType === "delete" ? 200 : 201,
                _shards: {
                    total: 1,
                    successful: 1,
                    failed: 0
                }
            };
            var item = {};
            item[opType] = body;
            return item;
        }

        var data = JSON.parse(context.getData() || "{}");
        var targets = data.fanoutTargets || [];
        var rawBody = String(context.getBody() || "").replace(/^\uFEFF/, "");
        var lines = rawBody.split(/\r?\n/);
        var items = [];
        var receivedAt = Date.now();
        var i = 0;

        context.sendMetric("elasticbeat_receiver.bulk.requests", 1);

        while (i < lines.length) {
            var line = lines[i];
            i += 1;
            if (line == null || String(line).trim() === "") {
                continue;
            }

            var actionObj;
            try {
                actionObj = JSON.parse(line);
            } catch (e) {
                log("skipping invalid bulk action line: " + e.message);
                continue;
            }

            var meta = actionMeta(actionObj);
            if (meta == null) {
                continue;
            }

            var doc = null;
            if (meta.opType !== "delete") {
                while (i < lines.length && String(lines[i]).trim() === "") {
                    i += 1;
                }
                if (i < lines.length) {
                    var docLine = lines[i];
                    i += 1;
                    try {
                        doc = JSON.parse(docLine);
                    } catch (e) {
                        doc = { _raw: String(docLine) };
                    }
                } else {
                    doc = {};
                }
            }

            items.push(successItem(meta.opType, meta.index, meta.id));
            context.sendMetric("elasticbeat_receiver.bulk.documents." + meta.opType, 1);

            if (targets.length > 0) {
                var payload = JSON.stringify({
                    source: "elasticbeat-receiver",
                    receivedAt: receivedAt,
                    index: meta.index,
                    opType: meta.opType,
                    id: meta.id,
                    doc: doc,
                    rawAction: meta.rawAction
                });
                for (var t = 0; t < targets.length; t++) {
                    var target = targets[t];
                    try {
                        context.sendMetric("elasticbeat_receiver.fanout.attempts", 1);
                        context.sendToStepAndForget(target.deploymentAccessId, target.stepId, payload);
                    } catch (e) {
                        context.sendMetric("elasticbeat_receiver.fanout.errors", 1);
                        log("fanout failed to " + target.deploymentAccessId + "/" + target.stepId + ": " + e.message);
                        context.addSystemError("fanout failed to " + target.deploymentAccessId + "/" + target.stepId + ": " + e.message);
                    }
                }
            }
        }

        context.setProperty("status_code", "200");
        context.setProperty("content_type", "application/json");
        context.removeHeader("content-type");
        context.setHeader("content-type", "application/json");
        context.setBody(JSON.stringify({
            took: 1,
            errors: false,
            items: items
        }));
    });
