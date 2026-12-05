import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(
  import.meta.dirname,
  '../../../resources/apps/prometheus-scraper/scrape-url-generator.js',
);

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/prometheus-scraper scrape-url-generator', () => {
  it('sets GET url from hostRef and path', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        id: 'node-local',
        hostRef: 'prom-node',
        path: '/metrics',
        scrapeKind: 'exposition',
      }),
    });
    await suite.run('resource', { context });
    expect(context.isErrored()).toBe(false);
    expect(context.__method).toBe('GET');
    expect(context.__url?.hostRef).toBe('prom-node');
    expect(context.__url?.path).toBe('/metrics');
    expect(JSON.parse(String(context.getProperty('prom_scrape_target')))).toMatchObject({
      id: 'node-local',
      hostRef: 'prom-node',
    });
  });
});
