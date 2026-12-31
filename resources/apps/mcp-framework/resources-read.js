doc
    .description("Read a registered MCP resource.")
    .inSchema({
        type: "object",
        description: "JSON-RPC request that reads a registered MCP resource.",
        required: ["jsonrpc", "id", "method"],
        properties: {
            jsonrpc: { type: "string", description: "JSON-RPC protocol version. Use 2.0." },
            id: { description: "Request id returned in the JSON-RPC response." },
            method: { type: "string", description: "MCP method name. Use resources/read." },
            params: {
                type: "object",
                description: "Resource identifier.",
                properties: {
                    uri: { type: "string", description: "URI of the registered resource to read." }
                }
            }
        }
    })
    .outSchema({
        type: "object",
        description: "Handler result that carries the resource contents or an error.",
        required: ["ok"],
        properties: {
            ok: { type: "boolean", description: "True when the resource is returned." },
            result: { type: "object", description: "Resource contents returned to the MCP client." },
            error: { type: "object", description: "Error details when the resource cannot be read." }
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
                        message: message == null || message === "" ? "Resource arguments were invalid" : "" + message,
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
                    message: message == null || message === "" ? "Resource callback failed" : "" + message,
                    data: allErrors.length === 0 ? undefined : {
                        errors: allErrors
                    }
                }
            };
        }

        function normalizeStaticResource(resource) {
            if (Array.isArray(resource.source.contents)) {
                return {
                    contents: resource.source.contents
                };
            }

            return {
                contents: [
                    {
                        uri: resource.uri,
                        mimeType: resource.mimeType,
                        text: resource.source.text == null ? "" : resource.source.text
                    }
                ]
            };
        }

        function normalizeDynamicResource(resource, body) {
            try {
                var parsed = JSON.parse(body);

                if (parsed != null && typeof parsed === "object" && Array.isArray(parsed.contents)) {
                    return parsed;
                }

                return {
                    contents: [
                        {
                            uri: resource.uri,
                            mimeType: resource.mimeType,
                            text: JSON.stringify(parsed)
                        }
                    ]
                };
            } catch (e) {
                return {
                    contents: [
                        {
                            uri: resource.uri,
                            mimeType: resource.mimeType,
                            text: body == null ? "" : "" + body
                        }
                    ]
                };
            }
        }

        try {
            var request = JSON.parse(context.getPassedMessageAsString());
            var params = request.params == null ? {} : request.params;
            var uri = params.uri;
            var resourceLookup = JSON.parse(
                context.sendToStep("registry", JSON.stringify({
                    action: "get-resource",
                    uri: uri
                })).getBody()
            );

            if (resourceLookup.ok !== true) {
                context.setBody(JSON.stringify(resourceLookup));
            } else {
                var resource = resourceLookup.result.resource;

                if (resource.source.type === "static") {
                    context.setBody(JSON.stringify({
                        ok: true,
                        result: normalizeStaticResource(resource)
                    }));
                } else {
                    var callbackPayload = {
                        uri: uri,
                        params: params,
                        resource: resource
                    };
                    var returnedContext = context.sendToStep(
                        resource.source.handler.deploymentAccessId,
                        resource.source.handler.stepId,
                        JSON.stringify(callbackPayload)
                    );

                    if (returnedContext.isErrored()) {
                        context.setBody(JSON.stringify(callbackError(returnedContext)));
                        return;
                    }

                    context.setBody(JSON.stringify({
                        ok: true,
                        result: normalizeDynamicResource(resource, returnedContext.getBody())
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
