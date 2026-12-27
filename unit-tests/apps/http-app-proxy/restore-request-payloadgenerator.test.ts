import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-app-proxy/restore-request-payloadgenerator.js');

const suite = createResourceSuite({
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
});
