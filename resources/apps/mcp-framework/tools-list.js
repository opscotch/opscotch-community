doc
    .description("List registered MCP tools.")
    .inSchema({
        type: "object",
        description: "JSON-RPC request that lists registered MCP tools.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use tools/list." },
            params: { type: "object", description: "Optional list parameters." }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result that carries the registered tool list or an error.",
        required: ["ok"],
        properties: {
            ok: { type: "boolean", description: "True when the tool list is returned." },
            result: { type: "object", description: "Registered tool descriptors." },
            error: { type: "object", description: "Error details when the list cannot be returned." }
        }
    })
    .run(() => {
        try {
            var registryResponse = JSON.parse(
                context.sendToStep("registry", JSON.stringify({
                    action: "list-tools"
                })).getBody()
            );

            if (registryResponse.ok !== true) {
                context.setBody(JSON.stringify(registryResponse));
            } else {
                context.setBody(JSON.stringify({
                    ok: true,
                    result: {
                        tools: registryResponse.result.tools.map(function(tool) {
                            return {
                                name: tool.name,
                                title: tool.title,
                                description: tool.description,
                                inputSchema: tool.inputSchema,
                                annotations: tool.annotations
                            };
                        })
                    }
                }));
            }
        } catch (e) {
            context.setBody(JSON.stringify({
                ok: false,
                error: {
                    code: -32603,
                    message: e.message
                }
            }));
        }
    });
