import fs from 'node:fs';
import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const communityResourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resourcesRoot = path.resolve(communityResourcesRoot, 'apps/opscotch-metricbeat-omad-mapper');
const sharedOmadJsLibsRoot = resourcesRoot;
const fixturesRoot = path.resolve(import.meta.dirname, '../../../apps/opscotch-metricbeat-omad-mapper/fixtures');
const stubReceiveMetrics = path.resolve(import.meta.dirname, '_helpers/stub-receive-metrics.js');

const suite = createResourceSuite({
  resourceDirs: [communityResourcesRoot, resourcesRoot],
  resources: [
    { id: 'receive-beat-event', resource: path.join(resourcesRoot, 'receive-beat-event.js') },
    { id: 'map-beat-event', resource: path.join(resourcesRoot, 'map-beat-event.js') },
    { id: 'forward-observations', resource: path.join(resourcesRoot, 'forward-observations.js') },
  ],
  deployments: {
    'metric-store-worker': {
      resources: [{ id: 'receive-metrics', resource: stubReceiveMetrics }],
    },
  },
});

const data = {
  producer: 'metricbeat-omad-mapper',
  dropUnmatched: true,
  deploymentIdFrom: 'host.name',
  defaultDeploymentId: 'onprem',
  timestampFrom: '@timestamp',
  storeAccessId: 'metric-store-worker',
  storeStepId: 'receive-metrics',
  interest: [
    {
      id: 'system.cpu.util',
      match: { 'event.module': 'system', 'event.dataset': 'system.cpu' },
      valueFrom: 'system.cpu.total.norm.pct',
      scale: 100,
      metricName: 'cpu.utilisation',
      metadataFrom: { host: 'host.name' },
      omad: {
        profile: 'host-gauge-high',
        enabledDetectors: ['MEAN_HIGH', 'MISSING'],
        policyVersion: 'host-v1',
      },
    },
  ],
  profiles: { 'host-gauge-high': { meanZScore: 3 } },
};

const cpuDoc = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'metricbeat-cpu.json'), 'utf8'));
const unmatchedDoc = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'metricbeat-unmatched.json'), 'utf8'));

describe('metricbeat-omad-mapper receive-beat-event', () => {
  it('maps and forwards a matched Metricbeat cpu doc', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        source: 'elasticbeat-receiver',
        receivedAt: 1733380000000,
        opType: 'index',
        id: 'cpu-1',
        doc: cpuDoc,
      }),
      data,
    });
    await suite.run('receive-beat-event', { context });
    expect(context.isErrored()).toBe(false);
    const out = JSON.parse(context.getBody() || '{}');
    expect(out).toMatchObject({
      ok: true,
      matched: true,
      forwarded: true,
      observationCount: 1,
    });
    expect(out.store).toMatchObject({ ok: true, ack: true, writeCount: 1 });
    // Cross-deploy sendToStep runs on the forward-observations child context; parent sees sibling invokes.
    expect((context.__sendToStepCalls || []).map((c: { stepName: string }) => c.stepName)).toEqual([
      'map-beat-event',
      'forward-observations',
    ]);
    expect((context.__metrics || []).map((m: { args: unknown[] }) => String(m.args[0]))).toEqual(
      expect.arrayContaining(['metricbeat_omad_mapper.accepted', 'metricbeat_omad_mapper.receive.accepted']),
    );
  });

  it('does not forward unmatched docs', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        source: 'elasticbeat-receiver',
        receivedAt: 1733380000000,
        opType: 'index',
        doc: unmatchedDoc,
      }),
      data,
    });
    await suite.run('receive-beat-event', { context });
    expect(context.isErrored()).toBe(false);
    const out = JSON.parse(context.getBody() || '{}');
    expect(out).toMatchObject({ ok: true, matched: false, forwarded: false, dropped: true });
    expect((context.__sendToStepCalls || []).map((c: { stepName: string }) => c.stepName)).toEqual([
      'map-beat-event',
    ]);
    expect((context.__metrics || []).map((m: { args: unknown[] }) => String(m.args[0]))).toEqual(
      expect.arrayContaining([
        'metricbeat_omad_mapper.rejected',
        'metricbeat_omad_mapper.receive.rejected',
        'metricbeat_omad_mapper.receive.rejected.unmatched',
      ]),
    );
  });
});
