doc
    .description("Read a sidecar signature as hex from a binary stream or a text body.")
    .outSchema({
        type: "object",
        required: ["signatureHex"],
        additionalProperties: false,
        properties: {
            signatureHex: { type: "string", minLength: 1 }
        }
    })
    .run(function () {
        var hex = String(context.getBody() || "");
        if (!hex.replace(/\s+/g, "")) {
            var stream = context.getStream();
            if (stream != null) {
                hex = context.bytes().toString(stream.readAll());
            }
        }
        hex = String(hex).replace(/\s+/g, "");
        if (!hex) {
            context.addUserError("signature sidecar was empty");
            context.sendMetric("http_file_sync.rejected", 1);
            return;
        }
        context.setBody(JSON.stringify({ signatureHex: hex }));
    });
