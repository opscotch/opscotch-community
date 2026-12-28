import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-file-sync/download-failed.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/http-file-sync download-failed', () => {
  it('records a user error when the remote GET fails', async () => {
    const context = createJavascriptContext({});

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(true);
  });
});
