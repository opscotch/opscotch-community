import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-app-proxy/unmatched-response.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-app-proxy unmatched-response', () => {
  it('returns a 404 for the unmatched path', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        method: 'GET',
        path: '/unknown',
        query: '',
        body: '',
      }),
    });

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe('404');
    expect(context.getBody()).toBe('{"error":"no route","path":"/unknown"}');
  });
});
