import fs from 'node:fs';
import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(
  import.meta.dirname,
  '../../../resources/apps/prometheus-scraper/parse-exposition.js',
);
const fixture = fs.readFileSync(
  path.resolve(import.meta.dirname, '../../../apps/prometheus-scraper/fixtures/node-exporter-snippet.txt'),
  'utf8',
);

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/prometheus-scraper parse-exposition', () => {
  it('parses gauges, counters, and labels', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({ text: fixture, receivedAt: 1733380000000 }),
    });
    await suite.run('resource', { context });
    expect(context.isErrored()).toBe(false);
    const out = JSON.parse(context.getBody() || '{}');
    expect(out.ok).toBe(true);
    expect(out.sampleCount).toBe(4);
    expect(out.samples).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'node_memory_MemAvailable_bytes',
          value: 1048576000,
          labels: {},
        }),
        expect.objectContaining({
          name: 'node_cpu_seconds_total',
          labels: { cpu: '0', mode: 'idle' },
          value: 12345.6,
        }),
        expect.objectContaining({
          name: 'go_goroutines',
          value: 42,
        }),
      ]),
    );
  });
});
