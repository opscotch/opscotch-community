doc
    .description("List registered MCP prompts.")
    .inSchema({
        type: "object",
        description: "JSON-RPC request that lists registered MCP prompts.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use prompts/list." },
            params: { type: "object", description: "Optional list parameters." }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result that carries the registered prompt list or an error.",
        required: ["ok"],
        properties: {
            ok: { type: "boolean", description: "True when the prompt list is returned." },
            result: { type: "object", description: "Registered prompt descriptors." },
            error: { type: "object", description: "Error details when the list cannot be returned." }
        }
    })
    .run(() => {
        try {
            var registryResponse = JSON.parse(
                context.sendToStep("registry", JSON.stringify({
                    action: "list-prompts"
                })).getBody()
            );

            if (registryResponse.ok !== true) {
                context.setBody(JSON.stringify(registryResponse));
            } else {
                context.setBody(JSON.stringify({
                    ok: true,
                    result: {
                        prompts: registryResponse.result.prompts.map(function(prompt) {
                            return {
                                name: prompt.name,
                                title: prompt.title,
                                description: prompt.description,
                                arguments: prompt.arguments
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
