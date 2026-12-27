import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resource = path.resolve(resourcesRoot, 'apps/http-app-proxy/passthrough-response.js');

const suite = createResourceSuite({
  resourceDirs: [resourcesRoot],
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-app-proxy passthrough-response', () => {
  it('returns a 404 when no route matched', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({ path: '/unknown' }),
      properties: {
        proxy_matched: 'false',
        proxy_status: '404',
        proxy_error_body: '{"error":"no route","path":"/unknown"}',
      },
    });

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe('404');
    expect(context.getBody()).toBe('{"error":"no route","path":"/unknown"}');
  });

  it('keeps the backend status and body', async () => {
    const context = createJavascriptContext({
      body: '{"app":"alpha"}',
      properties: {
        proxy_matched: 'true',
        status_code: '201',
      },
      headers: {
        'content-type': 'application/json',
      },
    });

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe('201');
    expect(context.getBody()).toBe('{"app":"alpha"}');
    expect(context.getHeader('content-type')).toBe('application/json');
  });

  it('prefers the backend content-type over the inbound request content-type', async () => {
    const context = createJavascriptContext({
      body: '{"app":"alpha"}',
      properties: {
        proxy_matched: 'true',
        status_code: '201',
        proxy_request_content_type: 'text/plain',
      },
      headers: {
        'content-type': ['text/plain', 'application/json'],
      },
    });

    await suite.run('resource', { context });

    expect(context.getHeader('content-type')).toBe('application/json');
  });
});
