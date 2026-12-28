doc
    .description("Report whether the local zip already matches the expected SHA-256.")
    .dataSchema({
        type: "object",
        required: ["expectedSha256", "fileAccessId", "zipFileName"],
        additionalProperties: true,
        properties: {
            expectedSha256: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
            fileAccessId: { type: "string", minLength: 1 },
            zipFileName: { type: "string", minLength: 1 }
        }
    })
    .outSchema({
        type: "object",
        required: ["unchanged"],
        additionalProperties: false,
        properties: {
            unchanged: { type: "boolean" },
            sha256: { type: "string" }
        }
    })
    .run(function () {
        var files = context.files(context.getData("fileAccessId"));
        var zipFileName = context.getData("zipFileName");
        var expected = String(context.getData("expectedSha256")).toLowerCase();
        var listing;
        try {
            listing = JSON.parse(files.list("") || "[]");
        } catch (e) {
            listing = [];
        }

        var present = false;
        if (Array.isArray(listing)) {
            for (var i = 0; i < listing.length; i++) {
                if (listing[i] && listing[i].name === zipFileName) {
                    present = true;
                    break;
                }
            }
        }

        if (!present) {
            context.setBody(JSON.stringify({ unchanged: false }));
            return;
        }

        var bytes = context.bytes();
        var digest = bytes.binaryToHex(bytes.sha256(files.reader(zipFileName).readAll())).toLowerCase();
        context.setBody(JSON.stringify({
            unchanged: digest === expected,
            sha256: digest
        }));
    });
