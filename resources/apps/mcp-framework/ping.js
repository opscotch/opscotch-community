doc
    .description("Return an empty result for an MCP ping request.")
    .inSchema({
        type: "object",
        description: "JSON-RPC ping request used to check that the MCP server is reachable.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use ping." },
            params: { type: "object", description: "Optional ping parameters." }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result for a successful ping.",
        required: ["ok", "result"],
        properties: {
            ok: { type: "boolean", description: "True when the ping succeeds." },
            result: { type: "object", description: "Empty result object." }
        }
    })
    .run(() => {
        context.setBody(JSON.stringify({
            ok: true,
            result: {}
        }));
    });
