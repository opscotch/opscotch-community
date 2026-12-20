import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const communityResourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resourcesRoot = path.resolve(communityResourcesRoot, 'apps/opscotch-prometheus-exporter');
const helpers = path.resolve(import.meta.dirname, '_helpers');

function suiteFor(stub: string) {
  return createResourceSuite({
    resourceDirs: [communityResourcesRoot, resourcesRoot],
    resources: [{ id: 'expose-metrics', resource: path.join(resourcesRoot, 'expose-metrics.js') }],
    deployments: {
      'sample-source': {
        resources: [{ id: 'latest-samples', resource: path.join(helpers, stub) }],
      },
    },
  });
}

async function expose(stub: string, data: Record<string, unknown> = {}) {
  const suite = suiteFor(stub);
  const context = createJavascriptContext({
    data: { sourceAccessId: 'sample-source', sourceStepId: 'latest-samples', ...data },
  });
  await suite.run('expose-metrics', { context });
  return context;
}

describe('opscotch-prometheus-exporter', () => {
  it('renders samples from the configured source as Prometheus text', async () => {
    const context = await expose('stub-samples.js');
    expect(context.isErrored()).toBe(false);
    expect(context.getBody()).toBe('queue_depth{queue="jobs"} 4.5 1700000100000\n');
    expect(context.getHeader('Content-Type')).toContain('text/plain');
    expect(context.getHeader('Access-Control-Allow-Origin')).toBe('*');
    expect(context.__sendToStepCalls.map((call) => call.stepName)).toEqual(['latest-samples']);
  });

  it('returns the documented empty body when the source has no samples', async () => {
    const context = await expose('stub-empty.js');
    expect(context.isErrored()).toBe(false);
    expect(context.getBody()).toBe('# no samples\n');
  });

  it('rejects a dotted name under the default Prometheus pattern and emits it when the pattern allows it', async () => {
    await expect(expose('stub-dotted.js')).rejects.toThrow('sample name is not accepted: cpu.utilisation');

    const accepted = await expose('stub-dotted.js', { metricNamePattern: '^[a-zA-Z_:][a-zA-Z0-9_:.-]*$' });
    expect(accepted.isErrored()).toBe(false);
    expect(accepted.getBody()).toBe('cpu.utilisation{host="web-1"} 12.5 1700000100000\n');
  });
});
