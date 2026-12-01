import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/aws/s3-response-handler.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/aws/s3-response-handler', () => {
  it('normalizes ListObjectsV2 XML into Contents key list', async () => {
    const context = createJavascriptContext({
      body: '<ListBucketResult><Contents><Key>a</Key></Contents><Contents><Key>b</Key></Contents></ListBucketResult>',
      properties: {
        status_code: 200,
        s3_operation: 'ListObjectsV2',
      },
    });
    (context as { xmlToJson?: (xml: string) => string }).xmlToJson = (xml: string) => {
      if (!xml.includes('<Contents>')) {
        return JSON.stringify({ ListBucketResult: {} });
      }
      return JSON.stringify({
        ListBucketResult: {
          Contents: [{ Key: 'a' }, { Key: 'b' }],
        },
      });
    };

    await suite.run('resource', { context });

    expect(JSON.parse(context.getBody() || '{}')).toEqual({
      Contents: [{ Key: 'a' }, { Key: 'b' }],
      IsTruncated: false,
    });
  });

  it('leaves GetObject success body untouched', async () => {
    const context = createJavascriptContext({
      body: '{"schemaVersion":1}',
      properties: {
        status_code: 200,
        s3_operation: 'GetObject',
      },
    });

    await suite.run('resource', { context });

    expect(context.getBody()).toBe('{"schemaVersion":1}');
  });

  it('preserves 412 and maps PreconditionFailed XML', async () => {
    const context = createJavascriptContext({
      body: '<Error><Code>PreconditionFailed</Code><Message>At least one of the pre-conditions you specified did not hold</Message></Error>',
      properties: {
        status_code: 412,
        s3_operation: 'PutObject',
      },
    });
    (context as { xmlToJson?: (xml: string) => string }).xmlToJson = () =>
      JSON.stringify({
        Error: {
          Code: 'PreconditionFailed',
          Message: 'At least one of the pre-conditions you specified did not hold',
        },
      });

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe(412);
    expect(JSON.parse(context.getBody() || '{}')).toEqual({
      Code: 'PreconditionFailed',
      __type: 'PreconditionFailed',
      Message: 'At least one of the pre-conditions you specified did not hold',
    });
  });

  it('maps NoSuchKey 404 XML for GetObject', async () => {
    const context = createJavascriptContext({
      body: '<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>',
      properties: {
        status_code: 404,
        s3_operation: 'GetObject',
      },
    });
    (context as { xmlToJson?: (xml: string) => string }).xmlToJson = () =>
      JSON.stringify({
        Error: {
          Code: 'NoSuchKey',
          Message: 'The specified key does not exist.',
        },
      });

    await suite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe(404);
    expect(JSON.parse(context.getBody() || '{}')).toEqual({
      Code: 'NoSuchKey',
      __type: 'NoSuchKey',
      Message: 'The specified key does not exist.',
    });
  });
});
