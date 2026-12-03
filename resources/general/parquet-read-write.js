// Demo: write Parquet, confirm binary framing, then decode with parquet.read.
// Platform API: context.codex().parquet() + context.bytes()
const parquet = context.codex().parquet();
const bytes = context.bytes();

parquet.registerSchema("events", {
  fields: [
    { name: "id", repetition: "REQUIRED", physicalType: "INT64" },
    { name: "active", repetition: "OPTIONAL", physicalType: "BOOLEAN" },
    {
      name: "label",
      repetition: "OPTIONAL",
      physicalType: "BYTE_ARRAY",
      logicalType: { type: "STRING" }
    }
  ]
});

const written = parquet.write("events", [
  { id: 7, active: true, label: "first" },
  { id: 8, label: "second" }
]);

// Binary read: Parquet files are framed with magic "PAR1" at both ends.
const size = bytes.getSize(written);
if (size < 8) {
  throw new Error("parquet bytes too small: " + size);
}
const magic = [0x50, 0x41, 0x52, 0x31]; // P A R 1
for (var i = 0; i < 4; i++) {
  var head = bytes.readByte(written, i);
  var tail = bytes.readByte(written, size - 4 + i);
  if (head !== magic[i] || tail !== magic[i]) {
    throw new Error(
      "parquet magic mismatch at index " +
        i +
        " head=" +
        head +
        " tail=" +
        tail +
        " size=" +
        size
    );
  }
}

const decoded = parquet.read("events", written);

const rowCount = decoded.size ? decoded.size() : decoded.length;
if (rowCount !== 2) {
  throw new Error("expected two rows, got " + rowCount);
}

const first = decoded.get ? decoded.get(0) : decoded[0];
const firstId = first.get ? first.get("id") : first.id;
if (Number(firstId) !== 7) {
  throw new Error("expected first row id 7, got " + firstId);
}

const exported = parquet.schemaFrom(written);
const fields = exported.fields || exported.get("fields");
const fieldCount = fields.size ? fields.size() : fields.length;
if (fieldCount !== 3) {
  throw new Error("expected three schema fields, got " + fieldCount);
}

bytes.release([written]);
context.sendMetric("parquet-read-write-pass", 1.0);
