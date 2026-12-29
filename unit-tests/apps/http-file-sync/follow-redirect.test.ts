import path from 'node:path';
import {
  createJavascriptContext,
  createJavascriptStateContext,
  createResourceSuite,
} from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-file-sync/follow-redirect.js');

const suite = createResourceSuite({
  strictSiblings: false,
  resources: [{ id: 'resource', resource }],
});

const data = {
  hostId: 'ui-dist',
  maxHops: '5',
  redirectStepId: 'download-redirect-zip',
};

describe('apps/http-file-sync follow-redirect', () => {
  it('sends the Location to the redirect step and copies the result body', async () => {
    const context = createJavascriptContext({
      data,
      passedMessage: '{}',
      headers: { Location: '["/ui.zip"]' },
      sendToStep(call) {
        if (call.stepName === 'download-redirect-zip') {
          return createJavascriptStateContext({
            body: JSON.stringify({ status: 'installed', sha256: 'abc' }),
          });
        }
      },
    });

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(false);
    expect(JSON.parse(context.getBody() || '{}')).toEqual({ status: 'installed', sha256: 'abc' });
    expect(context.__sendToStepCalls).toHaveLength(1);
    expect(JSON.parse(context.__sendToStepCalls[0].body || '{}')).toEqual({
      location: '/ui.zip',
      hop: 1,
      currentHostId: 'ui-dist',
    });
  });

  it('fails when the hop count exceeds maxHops', async () => {
    const context = createJavascriptContext({
      data: { ...data, maxHops: '1' },
      passedMessage: JSON.stringify({ location: '/chain-a.zip', hop: 1, currentHostId: 'ui-dist' }),
      headers: { Location: '["/ui.zip"]' },
    });

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(true);
    expect(context.__sendToStepCalls).toHaveLength(0);
  });

  it('fails when the redirect response has no Location header', async () => {
    const context = createJavascriptContext({
      data,
      passedMessage: '{}',
    });

    await suite.run('resource', { context });

    expect(context.hasUserErrors()).toBe(true);
  });
});
