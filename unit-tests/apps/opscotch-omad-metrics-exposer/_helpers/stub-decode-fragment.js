doc
  .description("Test stub for metric-store decodeFragment. Fragment payload is JSON { rows: [...] }.")
  .run(function () {
    var request = JSON.parse(context.getBody() || "{}");
    var fragment = request.fragment || {};
    var bytes = context.bytes();
    var handle = bytes.base64ToBinary(fragment.payloadBase64);
    var actual = bytes.binaryToHex(bytes.sha256(handle)).toLowerCase();
    if (actual !== fragment.checksumHex) {
      bytes.release([handle]);
      throw new Error("fragment checksum mismatch");
    }
    var text = bytes.toString(handle);
    bytes.release([handle]);
    var parsed = JSON.parse(text);
    var rows = Array.isArray(parsed.rows) ? parsed.rows : [];
    context.setBody(JSON.stringify({
      ok: true,
      operation: "decodeFragment",
      decoded: {
        schemaVersion: 1,
        format: "parquet",
        objectKey: fragment.objectKey || null,
        rowCount: rows.length,
        rows: rows
      }
    }));
  });
