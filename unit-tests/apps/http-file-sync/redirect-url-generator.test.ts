import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-file-sync/redirect-url-generator.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-file-sync redirect-url-generator', () => {
  it('GETs a relative Location on the current host id', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        location: '/ui.zip?sig=abc',
        hop: 1,
        currentHostId: 'ui-dist',
      }),
      data: {},
    });

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(false);
    expect(context.__method).toBe('GET');
    expect(context.__url).toEqual({ hostRef: 'ui-dist', path: '/ui.zip?sig=abc' });
    expect(context.getProperty('redirectHostId')).toBe('ui-dist');
  });

  it('maps an absolute Location through the longest redirectHosts prefix', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        location: 'https://cdn.example.invalid/files/ui.zip?sig=abc',
        hop: 1,
        currentHostId: 'ui-dist',
      }),
      data: {
        redirectHosts: {
          'https://cdn.example.invalid': 'ui-cdn',
          'https://cdn.example.invalid/files': 'ui-cdn-files',
        },
      },
    });

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(false);
    expect(context.__url).toEqual({ hostRef: 'ui-cdn-files', path: '/ui.zip?sig=abc' });
    expect(context.getProperty('redirectHostId')).toBe('ui-cdn-files');
  });

  it('fails closed when an absolute Location is unmapped', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        location: 'https://other.example.invalid/ui.zip',
        hop: 1,
        currentHostId: 'ui-dist',
      }),
      data: {
        redirectHosts: {
          'https://cdn.example.invalid': 'ui-cdn',
        },
      },
    });

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(true);
    expect(context.__url).toBeUndefined();
  });
});
