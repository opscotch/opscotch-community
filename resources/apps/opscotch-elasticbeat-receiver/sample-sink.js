doc
    .description("Sample sink that accepts elasticbeat fan-out envelopes for local verification")
    .inSchema({
        type: "object",
        required: ["source", "opType"],
        properties: {
            source: { type: "string" },
            receivedAt: {},
            index: {},
            opType: { type: "string" },
            id: {},
            doc: {},
            rawAction: {}
        }
    })
    .run(() => {
        var body = context.getBody();
        if (context.getData("debug_log") === true || context.getData("debug_log") === "true") {
            console.log("elasticbeat-sample-sink received: " + body);
        }
        context.setBody(JSON.stringify({
            ok: true,
            received: true
        }));
    });
