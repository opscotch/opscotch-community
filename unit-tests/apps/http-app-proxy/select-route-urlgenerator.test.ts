import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resource = path.resolve(resourcesRoot, 'apps/http-app-proxy/select-route-urlgenerator.js');

const suite = createResourceSuite({
  resourceDirs: [resourcesRoot],
  resources: [{ id: 'resource', resource }],
});

const routes = [
  { prefix: '/alpha', hostId: 'alpha', stripPrefix: true },
  { prefix: '/alpha/admin', hostId: 'alpha-admin', stripPrefix: true },
  { prefix: '/beta', hostId: 'beta', stripPrefix: false },
];

describe('apps/http-app-proxy select-route-urlgenerator', () => {
  it('strips the matched prefix and keeps the query string', async () => {
    const context = createJavascriptContext({
      data: { routes },
      body: JSON.stringify({
        method: 'GET',
        path: '/alpha/hello',
        query: 'x=1',
        body: '',
      }),
    });

    await suite.run('resource', { context });

    expect(context.getProperty('proxy_matched')).toBe('true');
    expect(context.__method).toBe('GET');
    expect(context.__url).toEqual({ hostRef: 'alpha', path: '/hello?x=1' });
    expect(context.getProperty('proxy_request_body')).toBe('');
    expect(context.getProperty('proxy_request_content_type')).toBe('');
  });

  it('stashes the inbound content-type for the response processor', async () => {
    const context = createJavascriptContext({
      data: { routes },
      body: JSON.stringify({
        method: 'POST',
        path: '/alpha/submit',
        query: '',
        body: 'payload-1',
      }),
      headers: {
        'content-type': 'text/plain',
      },
    });

    await suite.run('resource', { context });

    expect(context.getProperty('proxy_request_content_type')).toBe('text/plain');
    expect(JSON.parse(context.getProperty('proxy_forward_request_headers') || '{}')).toEqual({
      'content-type': ['text/plain'],
    });
  });

  it('captures allowed request headers case-insensitively and keeps every value', async () => {
    const context = createJavascriptContext({
      data: {
        routes,
        allowedRequestHeaders: ['Authorization', 'Accept', 'Cookie', 'Connection'],
      },
      body: JSON.stringify({
        method: 'GET',
        path: '/alpha/headers',
        query: '',
        body: '',
        headers: {
          authorization: 'Bearer wrapper',
        },
      }),
      headers: {
        authorization: 'Bearer client',
        accept: ['application/json', 'text/plain'],
        cookie: 'session=abc',
        connection: 'keep-alive',
        'x-trace': 'nope',
      },
    });

    await suite.run('resource', { context });

    expect(JSON.parse(context.getProperty('proxy_forward_request_headers') || '{}')).toEqual({
      authorization: ['Bearer client'],
      accept: ['application/json', 'text/plain'],
      cookie: ['session=abc'],
    });
  });

  it('does not forward unlisted request headers when the allowlist is omitted', async () => {
    const context = createJavascriptContext({
      data: { routes },
      body: JSON.stringify({
        method: 'GET',
        path: '/alpha/headers',
        query: '',
        body: '',
      }),
      headers: {
        authorization: 'Bearer client',
        'content-type': 'application/json',
      },
    });

    await suite.run('resource', { context });

    expect(JSON.parse(context.getProperty('proxy_forward_request_headers') || '{}')).toEqual({
      'content-type': ['application/json'],
    });
  });

  it('uses the longest matching prefix', async () => {
    const context = createJavascriptContext({
      data: { routes },
      body: JSON.stringify({
        method: 'POST',
        path: '/alpha/admin/users',
        query: null,
        body: '{"id":1}',
      }),
    });

    await suite.run('resource', { context });

    expect(context.__url).toEqual({ hostRef: 'alpha-admin', path: '/users' });
    expect(context.getProperty('proxy_request_body')).toBe('{"id":1}');
  });

  it('can forward the original path when stripPrefix is false', async () => {
    const context = createJavascriptContext({
      data: { routes },
      body: JSON.stringify({
        method: 'GET',
        path: '/beta/status',
        query: '',
        body: '',
      }),
    });

    await suite.run('resource', { context });

    expect(context.__url).toEqual({ hostRef: 'beta', path: '/beta/status' });
  });

  it('sends unmatched paths to the unmatched host', async () => {
    const context = createJavascriptContext({
      data: { routes },
      body: JSON.stringify({
        method: 'GET',
        path: '/unknown',
        query: '',
        body: '',
      }),
    });

    await suite.run('resource', { context });

    expect(context.getProperty('proxy_matched')).toBe('false');
    expect(context.getProperty('proxy_status')).toBe('404');
    expect(context.__method).toBe('GET');
    expect(context.__url).toEqual({ hostRef: 'unmatched', path: '/unknown' });
  });
});
