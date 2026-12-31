doc
    .description("Return MCP server metadata and capabilities.")
    .inSchema({
        type: "object",
        description: "JSON-RPC initialize request that starts an MCP session.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use initialize." },
            params: { type: "object", description: "Client protocol version and capabilities." }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result that carries the MCP server metadata.",
        required: ["ok", "result"],
        properties: {
            ok: { type: "boolean", description: "True when initialization succeeds." },
            result: { type: "object", description: "Protocol version, server info, and capabilities." }
        }
    })
    .run(() => {
        context.setBody(JSON.stringify({
            ok: true,
            result: {
                protocolVersion: "2025-03-26",
                serverInfo: {
                    name: "opscotch-mcp-framework",
                    version: "0.1.0"
                },
                capabilities: {
                    tools: {
                        listChanged: false
                    },
                    resources: {
                        listChanged: false,
                        subscribe: false
                    },
                    prompts: {
                        listChanged: false
                    }
                }
            }
        }));
    });
