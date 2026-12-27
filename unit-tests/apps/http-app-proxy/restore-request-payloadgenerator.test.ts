import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resource = path.resolve(resourcesRoot, 'apps/http-app-proxy/restore-request-payloadgenerator.js');

const suite = createResourceSuite({
  resourceDirs: [resourcesRoot],
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-app-proxy restore-request-payloadgenerator', () => {
  it('restores the stashed inbound body', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({ method: 'POST', path: '/submit', body: 'payload-1' }),
      properties: { proxy_request_body: 'payload-1' },
    });

    await suite.run('resource', { context });

    expect(context.getBody()).toBe('payload-1');
  });

  it('applies the stashed request headers and drops headers that were not stashed', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({ method: 'GET', path: '/headers' }),
      headers: {
        authorization: 'Bearer client',
        cookie: 'session=abc',
      },
      properties: {
        proxy_request_body: '',
        proxy_forward_request_headers: JSON.stringify({
          authorization: ['Bearer client'],
          accept: ['application/json', 'text/plain'],
        }),
      },
    });

    await suite.run('resource', { context });

    expect(context.getHeader('authorization')).toBe('Bearer client');
    // The runtime keeps every setHeader value. The unit-test shim stores the last value.
    const accept = context.getHeader('accept');
    expect(accept === 'text/plain' || JSON.stringify(accept) === JSON.stringify(['application/json', 'text/plain'])).toBe(true);
    expect(context.getHeader('cookie')).toBeFalsy();
  });
});
