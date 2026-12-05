import fs from 'node:fs';
import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(
  import.meta.dirname,
  '../../../resources/apps/prometheus-scraper/scrape-results-processor.js',
);
const fixture = fs.readFileSync(
  path.resolve(import.meta.dirname, '../../../apps/prometheus-scraper/fixtures/node-exporter-snippet.txt'),
  'utf8',
);

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/prometheus-scraper scrape-results-processor', () => {
  it('parses exposition and fans out a neutral envelope', async () => {
    const context = createJavascriptContext({
      body: fixture,
      data: {
        fanoutTargets: [{ deploymentAccessId: 'prometheus-omad-mapper', stepId: 'receive-prom-event' }],
      },
      properties: {
        prom_scrape_target: JSON.stringify({
          id: 'node-local',
          hostRef: 'prom-node',
          path: '/metrics',
          scrapeKind: 'exposition',
        }),
      },
    });
    await suite.run('resource', { context });
    expect(context.isErrored()).toBe(false);
    const out = JSON.parse(context.getBody() || '{}');
    expect(out).toMatchObject({
      ok: true,
      targetId: 'node-local',
      hostRef: 'prom-node',
      sampleCount: 4,
      fanoutTargets: 1,
    });
    expect(context.__sendToStepAndForgetCalls).toHaveLength(1);
    const call = context.__sendToStepAndForgetCalls[0];
    expect(call.deploymentAccessId).toBe('prometheus-omad-mapper');
    expect(call.stepName).toBe('receive-prom-event');
    const envelope = JSON.parse(String(call.body));
    expect(envelope).toMatchObject({
      source: 'prometheus-scraper',
      targetId: 'node-local',
      hostRef: 'prom-node',
      path: '/metrics',
      scrapeKind: 'exposition',
    });
    expect(envelope.samples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'node_memory_MemAvailable_bytes', value: 1048576000 }),
        expect.objectContaining({
          name: 'node_cpu_seconds_total',
          labels: { cpu: '0', mode: 'user' },
          value: 100.5,
        }),
      ]),
    );
    expect((context.__metrics || []).map((m: { args: unknown[] }) => String(m.args[0]))).toEqual(
      expect.arrayContaining([
        'prometheus_scraper.scrape.attempts',
        'prometheus_scraper.scrape.success',
        'prometheus_scraper.scrape.samples',
        'prometheus_scraper.fanout.attempts',
      ]),
    );
  });
});
