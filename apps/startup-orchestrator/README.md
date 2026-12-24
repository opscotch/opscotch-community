# Startup Orchestrator

Composite coordinator that runs an ordered startup plan across sibling deployments.

## Properties

- Runs once at startup via a `runOnce` step
- Reads a `startupPlan` array from deployment `data`
- Calls each named deployment access id and step id in order
- Supports `mode: "forget"` for fire-and-forget calls
- Stops the plan when a called step returns an error

## Included Files

- `bootstrap.json`: single deployment record for embedding into a larger bootstrap array
- `workflow.json`: `runOnce` startup plan executor
- `resources/apps/startup-orchestrator/execute-startup-plan.js`: plan runner

## Purpose

Use this app when a composite needs deterministic startup sequencing without hard-coding sibling knowledge into the participating apps.

Typical uses include:

- registering composite participants with a shared framework
- activating listeners or polling loops only after registration completes
- replaying composite startup order after a coordinated reload

## Bootstrap details

The orchestrator expects a `startupPlan` array in deployment `data`. Each entry names a deployment access id and step id to call.

```json
{
    "deploymentId": "startup-orchestrator",
    "remoteConfiguration": "workflow.json",
    "startupPriority": 100,
    "allowDeploymentAccess": [
        {
            "id": "participant-a",
            "deploymentId": "participant-a",
            "access": "call"
        },
        {
            "id": "participant-b",
            "deploymentId": "participant-b",
            "access": "call"
        }
    ],
    "data": {
        "startupPlan": [
            {
                "deploymentAccessId": "participant-a",
                "stepId": "register-capabilities"
            },
            {
                "deploymentAccessId": "participant-b",
                "stepId": "activate-runtime"
            }
        ]
    }
}
```

## Participant expectations

Apps called by the orchestrator should expose explicit cross-deployment integration steps such as:

- `register-*`
- `activate-*`
- `reconcile-*`

If those apps also support standalone mode, any autonomous startup behavior should be disable-able through bootstrap `data`.
