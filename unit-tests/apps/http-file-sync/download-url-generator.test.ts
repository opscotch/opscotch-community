import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-file-sync/download-url-generator.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-file-sync download-url-generator', () => {
  it('GETs the configured host and path', async () => {
    const context = createJavascriptContext({
      data: {
        hostId: 'ui-dist',
        path: '/ui.zip',
      },
    });

    await suite.run('resource', { context });

    expect(context.__method).toBe('GET');
    expect(context.__url).toEqual({ hostRef: 'ui-dist', path: '/ui.zip' });
  });
});
