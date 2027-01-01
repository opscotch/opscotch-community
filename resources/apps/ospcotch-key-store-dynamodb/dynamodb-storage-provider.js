doc
  .description("Route the storage contract to the DynamoDB provider")
  .inSchema({
    oneOf: [
      {
        type: "object",
        description: "Read an opaque public record pair, and the secret record when requested.",
        required: ["operation", "pairId", "publicRecordId", "secretRecordId", "includeSecret"],
        additionalProperties: false,
        properties: {
          operation: { const: "getPair", description: "Read an existing opaque record pair." },
          pairId: { type: "string", minLength: 1, maxLength: 128, description: "Stable id of the key pair." },
          publicRecordId: { type: "string", minLength: 1, maxLength: 128, description: "Storage id of the public record." },
          secretRecordId: { type: "string", minLength: 1, maxLength: 128, description: "Storage id of the secret record." },
          includeSecret: { type: "boolean", description: "Return the secret record with the public record." }
        }
      },
      {
        type: "object",
        description: "Create an opaque public and secret record pair only when both records are absent.",
        required: ["operation", "pairId", "publicRecordId", "secretRecordId", "publicRecord", "secretRecord"],
        additionalProperties: false,
        properties: {
          operation: { const: "putPairIfAbsent", description: "Create the record pair only when both records are absent." },
          pairId: { type: "string", minLength: 1, maxLength: 128, description: "Stable id of the key pair." },
          publicRecordId: { type: "string", minLength: 1, maxLength: 128, description: "Storage id of the public record." },
          secretRecordId: { type: "string", minLength: 1, maxLength: 128, description: "Storage id of the secret record." },
          publicRecord: { type: "object", description: "Opaque public record to store." },
          secretRecord: { type: "object", description: "Opaque secret record to store." }
        }
      }
    ]
  })
  .outSchema({
    oneOf: [
      {
        type: "object",
        description: "The requested pair was found.",
        required: ["status", "recordVersion", "publicRecord"],
        additionalProperties: false,
        properties: {
          status: { const: "ok", description: "The pair was read." },
          recordVersion: { type: "number", description: "Stored record version." },
          publicRecord: { type: "object", description: "Opaque public record." },
          secretRecord: { type: "object", description: "Opaque secret record, present when includeSecret is true." }
        }
      },
      {
        type: "object",
        description: "The pair was created.",
        required: ["status", "recordVersion"],
        additionalProperties: false,
        properties: {
          status: { const: "created", description: "The pair was stored." },
          recordVersion: { type: "number", description: "Stored record version." }
        }
      },
      {
        type: "object",
        description: "The requested pair is absent.",
        required: ["status"],
        additionalProperties: false,
        properties: {
          status: { const: "not-found", description: "No public record exists for the requested pair." }
        }
      },
      {
        type: "object",
        description: "The pair already exists.",
        required: ["status", "error"],
        additionalProperties: false,
        properties: {
          status: { const: "conflict", description: "The pair was not created because a record already exists." },
          error: { type: "string", description: "Conflict detail." }
        }
      }
    ]
  })
  .run(() => {
    const response = context.sendToStep("storage-provider-dynamodb", context.getBody());
    if (response.isErrored()) {
      throw new Error("storage provider unavailable");
    }
    context.setBody(response.getBody());
  });
