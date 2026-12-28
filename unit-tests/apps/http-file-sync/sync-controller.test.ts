import path from 'node:path';
import {
  createJavascriptContext,
  createJavascriptStateContext,
  createResourceSuite,
} from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/http-file-sync/sync-controller.js');

const suite = createResourceSuite({
  strictSiblings: false,
  resources: [{ id: 'resource', resource }],
});

const data = {
  hostId: 'ui-dist',
  path: '/ui.zip',
  expectedSha256: 'b38ce5c96a70e5c9db51195539e25d42330d1559d1fb0045d72d08864bc7ee6d',
  fileAccessId: 'ui-zip-dir',
  zipFileName: 'ui.zip',
  tempFileName: 'ui.zip.part',
};

describe('apps/http-file-sync sync-controller', () => {
  it('skips the download when the local zip already matches', async () => {
    const context = createJavascriptContext({
      data,
      sendToStep(call) {
        if (call.stepName === 'check-local') {
          return createJavascriptStateContext({
            body: JSON.stringify({ unchanged: true, sha256: data.expectedSha256 }),
          });
        }
      },
    });

    await suite.run('resource', { context });

    expect(JSON.parse(context.getBody() || '{}')).toEqual({ status: 'unchanged' });
    expect(context.__sendToStepCalls.map((call) => call.stepName)).toEqual(['check-local']);
  });

  it('downloads when the local zip is missing or stale', async () => {
    const context = createJavascriptContext({
      data,
      sendToStep(call) {
        if (call.stepName === 'check-local') {
          return createJavascriptStateContext({
            body: JSON.stringify({ unchanged: false }),
          });
        }
        if (call.stepName === 'download-zip') {
          return createJavascriptStateContext({
            body: JSON.stringify({ status: 'installed', sha256: data.expectedSha256 }),
          });
        }
      },
    });

    await suite.run('resource', { context });

    expect(JSON.parse(context.getBody() || '{}')).toEqual({
      status: 'installed',
      sha256: data.expectedSha256,
    });
    expect(context.__sendToStepCalls.map((call) => call.stepName)).toEqual(['check-local', 'download-zip']);
  });
});
