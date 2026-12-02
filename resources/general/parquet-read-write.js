// Demo: register a flat Parquet schema, write rows, read them back.
// Platform API: context.codex().parquet()
const parquet = context.codex().parquet();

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

context.bytes().release([written]);
context.sendMetric("parquet-read-write-pass", 1.0);
