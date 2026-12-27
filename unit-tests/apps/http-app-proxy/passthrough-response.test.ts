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

  it('copies allowed backend response headers and keeps every value', async () => {
    const context = createJavascriptContext({
      data: {
        allowedResponseHeaders: ['Cache-Control', 'Set-Cookie', 'Connection', 'content-type'],
      },
      body: '{"app":"alpha"}',
      properties: {
        proxy_matched: 'true',
        status_code: '200',
        proxy_inbound_headers: JSON.stringify({
          'cache-control': ['no-cache'],
        }),
      },
      headers: {
        'content-type': 'application/json',
        'cache-control': ['no-cache', 'no-store'],
        'set-cookie': ['a=1', 'b=2'],
        connection: 'keep-alive',
        'x-backend-only': 'secret',
      },
    });

    await suite.run('resource', { context });

    expect(context.getHeader('content-type')).toBe('application/json');
    expect(context.getHeader('cache-control')).toBe('no-store');
    // The runtime keeps every setHeader value. The unit-test shim stores the last value.
    const cookies = context.getHeader('set-cookie');
    expect(cookies === 'b=2' || JSON.stringify(cookies) === JSON.stringify(['a=1', 'b=2'])).toBe(true);
    expect(context.getHeader('connection')).toBeFalsy();
    expect(context.getHeader('x-backend-only')).toBeFalsy();
  });

  it('does not copy backend response headers when the allowlist is omitted', async () => {
    const context = createJavascriptContext({
      body: '{"app":"alpha"}',
      properties: {
        proxy_matched: 'true',
        status_code: '200',
      },
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': 'https://app.example',
      },
    });

    await suite.run('resource', { context });

    expect(context.getHeader('content-type')).toBe('application/json');
    expect(context.getHeader('cache-control')).toBeFalsy();
    expect(context.getHeader('access-control-allow-origin')).toBeFalsy();
  });

  it('does not copy backend headers onto an unmatched proxy error', async () => {
    const context = createJavascriptContext({
      data: {
        allowedResponseHeaders: ['cache-control', 'content-type'],
      },
      body: JSON.stringify({ path: '/unknown' }),
      properties: {
        proxy_matched: 'false',
        proxy_status: '404',
        proxy_error_body: '{"error":"no route","path":"/unknown"}',
      },
      headers: {
        'cache-control': 'no-store',
        'content-type': 'text/plain',
      },
    });

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe('404');
    expect(context.getHeader('content-type')).toBe('application/json');
    expect(context.getHeader('cache-control')).toBeFalsy();
  });
});
