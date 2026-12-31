doc
    .description("Return a registered MCP prompt.")
    .inSchema({
        type: "object",
        description: "JSON-RPC request that returns a registered MCP prompt.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use prompts/get." },
            params: {
                type: "object",
                description: "Prompt name and arguments.",
                properties: {
                    name: { type: "string", description: "Registered prompt name to return." },
                    arguments: { type: "object", description: "Arguments used to fill the prompt." }
                }
            }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result that carries the prompt messages or an error.",
        required: ["ok"],
        properties: {
            ok: { type: "boolean", description: "True when the prompt is returned." },
            result: { type: "object", description: "Prompt messages returned to the MCP client." },
            error: { type: "object", description: "Error details when the prompt cannot be returned." }
        }
    })
    .run(() => {
        function callbackError(returnedContext) {
            var userErrors = returnedContext.getUserErrors();
            var allErrors = returnedContext.getAllErrors();
            var message;

            if (userErrors.length > 0) {
                message = returnedContext.getFirstError(userErrors);

                return {
                    ok: false,
                    error: {
                        code: -32602,
                        message: message == null || message === "" ? "Prompt arguments were invalid" : "" + message,
                        data: {
                            userErrors: userErrors
                        }
                    }
                };
            }

            message = returnedContext.getFirstError(allErrors);

            return {
                ok: false,
                error: {
                    code: -32603,
                    message: message == null || message === "" ? "Prompt callback failed" : "" + message,
                    data: allErrors.length === 0 ? undefined : {
                        errors: allErrors
                    }
                }
            };
        }

        function normalizeStaticPrompt(prompt) {
            if (Array.isArray(prompt.source.messages)) {
                return {
                    description: prompt.description,
                    messages: prompt.source.messages
                };
            }

            return {
                description: prompt.description,
                messages: [
                    {
                        role: "user",
                        content: {
                            type: "text",
                            text: prompt.source.text == null ? "" : prompt.source.text
                        }
                    }
                ]
            };
        }

        function normalizeDynamicPrompt(prompt, body) {
            try {
                var parsed = JSON.parse(body);

                if (parsed != null && typeof parsed === "object" && Array.isArray(parsed.messages)) {
                    return parsed;
                }

                return {
                    description: prompt.description,
                    messages: [
                        {
                            role: "user",
                            content: {
                                type: "text",
                                text: JSON.stringify(parsed)
                            }
                        }
                    ]
                };
            } catch (e) {
                return {
                    description: prompt.description,
                    messages: [
                        {
                            role: "user",
                            content: {
                                type: "text",
                                text: body == null ? "" : "" + body
                            }
                        }
                    ]
                };
            }
        }

        try {
            var request = JSON.parse(context.getPassedMessageAsString());
            var params = request.params == null ? {} : request.params;
            var promptName = params.name;
            var promptLookup = JSON.parse(
                context.sendToStep("registry", JSON.stringify({
                    action: "get-prompt",
                    name: promptName
                })).getBody()
            );

            if (promptLookup.ok !== true) {
                context.setBody(JSON.stringify(promptLookup));
            } else {
                var prompt = promptLookup.result.prompt;

                if (prompt.source.type === "static") {
                    context.setBody(JSON.stringify({
                        ok: true,
                        result: normalizeStaticPrompt(prompt)
                    }));
                } else {
                    var callbackPayload = {
                        name: promptName,
                        arguments: params.arguments == null ? {} : params.arguments,
                        prompt: prompt
                    };
                    var returnedContext = context.sendToStep(
                        prompt.source.handler.deploymentAccessId,
                        prompt.source.handler.stepId,
                        JSON.stringify(callbackPayload)
                    );

                    if (returnedContext.isErrored()) {
                        context.setBody(JSON.stringify(callbackError(returnedContext)));
                        return;
                    }

                    context.setBody(JSON.stringify({
                        ok: true,
                        result: normalizeDynamicPrompt(prompt, returnedContext.getBody())
                    }));
                }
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
