doc
    .description("Register tools, prompts, and resources from a sibling deployment into the shared MCP server.")
    .inSchema({
        type: "object",
        description: "Registration payload that publishes capabilities into the shared MCP server.",
        required: ["namespace"],
        properties: {
            namespace: { type: "string", description: "Unique namespace for the registering deployment." },
            replace: { type: "boolean", description: "Replace any existing registration for this namespace." },
            tools: {
                type: "array",
                description: "Tools to publish on the shared MCP server.",
                items: {
                    type: "object",
                    required: ["name", "handler", "annotations"],
                    properties: {
                        name: { type: "string", description: "Tool name exposed to MCP clients." },
                        title: { type: "string", description: "Human-readable tool title." },
                        description: { type: "string", description: "What the tool does." },
                        inputSchema: { type: "object", description: "JSON Schema for the tool arguments." },
                        handler: { type: "object", description: "Sibling callback that runs when the tool is called." },
                        annotations: {
                            type: "object",
                            description: "MCP tool behaviour hints.",
                            required: ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"],
                            properties: {
                                readOnlyHint: { type: "boolean", description: "True when the tool does not modify state." },
                                destructiveHint: { type: "boolean", description: "True when the tool can destroy or overwrite data." },
                                idempotentHint: { type: "boolean", description: "True when repeating the call has the same effect." },
                                openWorldHint: { type: "boolean", description: "True when the tool interacts with external systems." }
                            }
                        }
                    }
                }
            },
            resources: { type: "array", description: "Resources to publish on the shared MCP server." },
            prompts: { type: "array", description: "Prompts to publish on the shared MCP server." }
        }
    })
    .outSchema({
        type: "object",
        description: "Registration result.",
        required: ["ok"],
        properties: {
            ok: { type: "boolean", description: "True when the registration is accepted." },
            result: { type: "object", description: "Registry details for the accepted registration." },
            error: { type: "object", description: "Error details when registration fails." }
        }
    })
    .run(() => {
        function run() {
            try {
                var payload = JSON.parse(context.getPassedMessageAsString());
                var registryResponse = JSON.parse(
                    context.sendToStep("registry", JSON.stringify({
                        action: "register",
                        payload: payload
                    })).getBody()
                );

                context.setBody(JSON.stringify(registryResponse));
            } catch (e) {
                context.setBody(JSON.stringify({
                    ok: false,
                    error: {
                        code: -32602,
                        message: e.message
                    }
                }));
            }
        }

        run();
    });
