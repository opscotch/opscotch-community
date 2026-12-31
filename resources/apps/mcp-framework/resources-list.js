doc
    .description("List registered MCP resources.")
    .inSchema({
        type: "object",
        description: "JSON-RPC request that lists registered MCP resources.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use resources/list." },
            params: { type: "object", description: "Optional list parameters." }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result that carries the registered resource list or an error.",
        required: ["ok"],
        properties: {
            ok: { type: "boolean", description: "True when the resource list is returned." },
            result: { type: "object", description: "Registered resource descriptors." },
            error: { type: "object", description: "Error details when the list cannot be returned." }
        }
    })
    .run(() => {
        try {
            var registryResponse = JSON.parse(
                context.sendToStep("registry", JSON.stringify({
                    action: "list-resources"
                })).getBody()
            );

            if (registryResponse.ok !== true) {
                context.setBody(JSON.stringify(registryResponse));
            } else {
                context.setBody(JSON.stringify({
                    ok: true,
                    result: {
                        resources: registryResponse.result.resources.map(function(resource) {
                            return {
                                uri: resource.uri,
                                name: resource.name,
                                description: resource.description,
                                mimeType: resource.mimeType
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
