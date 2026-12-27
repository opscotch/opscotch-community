import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-app-proxy/health.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-app-proxy health', () => {
  it('returns ok', async () => {
    const context = createJavascriptContext({});

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe('200');
    expect(context.getBody()).toBe('{"status":"ok"}');
  });
});
