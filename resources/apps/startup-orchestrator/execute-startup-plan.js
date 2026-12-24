doc
    .description("Execute the composite startup plan in order")
    .run(() => {
        var startupPlan = JSON.parse(context.getData("startupPlan") || "[]");

        startupPlan.forEach(item => {
            var body = item.body == null
                ? ""
                : (typeof item.body === "string" ? item.body : JSON.stringify(item.body));

            if (item.mode === "forget") {
                context.sendToStepAndForget(item.deploymentAccessId, item.stepId, body);
                return;
            }

            var response = context.sendToStep(item.deploymentAccessId, item.stepId, body);
            if (response && response.isErrored()) {
                throw new Error(response.getFirstError(response.getAllErrors()) || ("Startup plan failed for " + item.stepId));
            }
        });
    });
