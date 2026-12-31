doc
    .description("Accept the MCP notifications/initialized handshake.")
    .inSchema({
        type: "object",
        description: "JSON-RPC notification that the client has finished initialization.",
        required: ["jsonrpc", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            method: { type: "string", description: "MCP method name. Use notifications/initialized." },
            params: { type: "object", description: "Optional notification parameters." }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result for the initialized notification.",
        required: ["ok", "result"],
        properties: {
            ok: { type: "boolean", description: "True when the notification is accepted." },
            result: { type: "object", description: "Empty result object." }
        }
    })
    .run(() => {
        context.setBody(JSON.stringify({
            ok: true,
            result: {}
        }));
    });
