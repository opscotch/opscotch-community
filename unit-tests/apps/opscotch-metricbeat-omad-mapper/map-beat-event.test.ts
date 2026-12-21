import fs from 'node:fs';
import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const communityResourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resourcesRoot = path.resolve(communityResourcesRoot, 'apps/opscotch-metricbeat-omad-mapper');
const sharedOmadJsLibsRoot = resourcesRoot;
const fixturesRoot = path.resolve(import.meta.dirname, '../../../apps/opscotch-metricbeat-omad-mapper/fixtures');
const mapResource = path.join(resourcesRoot, 'map-beat-event.js');

const suite = createResourceSuite({
  resourceDirs: [communityResourcesRoot, resourcesRoot],
  resources: [{ id: 'map-beat-event', resource: mapResource }],
});

const starterInterest = [
  {
    id: 'system.cpu.util',
    match: { 'event.module': 'system', 'event.dataset': 'system.cpu' },
    valueFrom: 'system.cpu.total.norm.pct',
    scale: 100,
    metricName: 'cpu.utilisation',
    metadataFrom: { host: 'host.name' },
    omad: {
      profile: 'host-gauge-high',
      enabledDetectors: ['MEAN_HIGH', 'LEVEL_SHIFT_UP', 'TREND_UP', 'MISSING'],
      policyVersion: 'host-v1',
    },
  },
  {
    id: 'system.filesystem.used',
    match: { 'event.dataset': 'system.filesystem' },
    valueFrom: 'system.filesystem.used.pct',
    metricName: 'disk.used_pct.${system.filesystem.mount_point}',
    metadataFrom: {
      mount: 'system.filesystem.mount_point',
      host: 'host.name',
    },
    omad: {
      profile: 'host-disk',
      enabledDetectors: ['MEAN_HIGH', 'TREND_UP', 'LEVEL_SHIFT_UP', 'MISSING'],
      policyVersion: 'host-v1',
    },
  },
];

const starterData = {
  producer: 'metricbeat-omad-mapper',
  dropUnmatched: true,
  deploymentIdFrom: 'host.name',
  defaultDeploymentId: 'onprem',
  timestampFrom: '@timestamp',
  interest: starterInterest,
  profiles: {
    'host-gauge-high': { meanZScore: 3 },
    'host-disk': { meanZScore: 2.5 },
  },
};

function metricKeys(context: { __metrics?: { args: unknown[] }[] }) {
  return (context.__metrics || []).map((m) => String(m.args[0]));
}

async function runMap(body: unknown, data?: Record<string, unknown>) {
  const context = createJavascriptContext({
    body: JSON.stringify(body),
    data: { ...starterData, ...(data || {}) },
  });
  await suite.run('map-beat-event', { context });
  if (context.isErrored()) {
    throw new Error(context.getFirstError(context.getAllErrors()) || 'map-beat-event errored');
  }
  return { result: JSON.parse(context.getBody() || '{}'), context };
}

const cpuDoc = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'metricbeat-cpu.json'), 'utf8'));
const fsDoc = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'metricbeat-filesystem.json'), 'utf8'));
const unmatchedDoc = JSON.parse(fs.readFileSync(path.join(fixturesRoot, 'metricbeat-unmatched.json'), 'utf8'));

describe('metricbeat-omad-mapper map-beat-event', () => {
  it('maps cpu with scale and omad annotations', async () => {
    const { result, context } = await runMap({
      source: 'elasticbeat-receiver',
      receivedAt: 1733380000000,
      index: 'metricbeat-8.11.0',
      opType: 'index',
      id: 'cpu-1',
      doc: cpuDoc,
    });
    expect(result.ok).toBe(true);
    expect(result.matched).toBe(true);
    expect(result.observationCount).toBe(1);
    expect(result.batch.observations[0]).toMatchObject({
      metricName: 'cpu.utilisation',
      value: 41.2,
      deploymentId: 'web-1',
    });
    expect(result.batch.observations[0].metadata.omad).toMatchObject({
      interestId: 'system.cpu.util',
      profile: 'host-gauge-high',
      policyVersion: 'host-v1',
      enabledDetectors: ['MEAN_HIGH', 'LEVEL_SHIFT_UP', 'TREND_UP', 'MISSING'],
    });
    expect(result.batch.observations[0].metadata.omad.source.dataset).toBe('system.cpu');
    expect(result.batch.observations[0].timestampMs).toBe(Date.parse('2026-12-05T04:00:00.000Z'));
    expect(metricKeys(context)).toEqual(
      expect.arrayContaining(['metricbeat_omad_mapper.accepted', 'metricbeat_omad_mapper.map.accepted']),
    );
  });

  it('templates filesystem metricName with mount point', async () => {
    const { result } = await runMap({
      source: 'elasticbeat-receiver',
      receivedAt: 1733380000000,
      opType: 'index',
      id: 'fs-1',
      doc: fsDoc,
    });
    expect(result.matched).toBe(true);
    expect(result.batch.observations[0].metricName).toBe('disk.used_pct._var');
    expect(result.batch.observations[0].metadata.mount).toBe('/var');
    expect(result.batch.observations[0].value).toBe(72.5);
  });

  it('skips a matched filesystem doc whose used percentage is missing', async () => {
    const { result } = await runMap({
      source: 'elasticbeat-receiver',
      receivedAt: 1733380000000,
      opType: 'index',
      id: 'fs-missing',
      doc: {
        '@timestamp': '2026-12-05T04:00:00.000Z',
        host: { name: 'web-1' },
        event: { module: 'system', dataset: 'system.filesystem' },
        system: { filesystem: { mount_point: '/run/docker/netns/default' } },
      },
    });
    expect(result.ok).toBe(true);
    expect(result.matched).toBe(false);
    expect(result.dropped).toBe(true);
    expect(result.hits[0]).toMatchObject({ interestId: 'system.filesystem.used', skipped: 'non_finite_value' });
  });

  it('drops unmatched docs when dropUnmatched is true', async () => {
    const { result, context } = await runMap({
      source: 'elasticbeat-receiver',
      receivedAt: 1733380000000,
      opType: 'index',
      doc: unmatchedDoc,
    });
    expect(result.ok).toBe(true);
    expect(result.matched).toBe(false);
    expect(result.dropped).toBe(true);
    expect(result.observationCount).toBe(0);
    expect(result.batch).toBeNull();
    expect(metricKeys(context)).toEqual(
      expect.arrayContaining([
        'metricbeat_omad_mapper.rejected',
        'metricbeat_omad_mapper.map.rejected',
        'metricbeat_omad_mapper.map.rejected.unmatched',
      ]),
    );
  });

  it('explain lists hits without requiring store forward', async () => {
    const { result } = await runMap({
      operation: 'explain',
      doc: cpuDoc,
    });
    expect(result.operation).toBe('explain');
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].interestId).toBe('system.cpu.util');
    expect(result.observations[0].metricName).toBe('cpu.utilisation');
  });
});
