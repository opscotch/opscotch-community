import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/aws/s3-urlgenerator.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('apps/aws/s3-urlgenerator', () => {
  it('builds GetObject path-style object URLs', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        operationName: 'GetObject',
        body: { Bucket: 'example-bucket', Key: 'state/v1/a.json' },
      }),
      data: { hostId: 's3' },
    });

    await suite.run('resource', { context });

    expect(context.__url).toEqual({
      hostRef: 's3',
      path: '/example-bucket/state/v1/a.json',
    });
    expect(context.getProperty('uri')).toBe('/example-bucket/state/v1/a.json');
    expect(context.getProperty('queryString')).toBe('');
    expect(context.getProperty('s3_operation')).toBe('GetObject');
  });

  it('builds ListObjectsV2 URLs with list-type and prefix', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        operationName: 'ListObjectsV2',
        body: { Bucket: 'example-bucket', Prefix: 'state/v1/' },
      }),
      data: { hostId: 's3' },
    });

    await suite.run('resource', { context });

    expect(context.__url).toEqual({
      hostRef: 's3',
      path: '/example-bucket?list-type=2&prefix=state%2Fv1%2F',
    });
    expect(context.getProperty('uri')).toBe('/example-bucket');
    expect(context.getProperty('queryString')).toBe('list-type=2&prefix=state%2Fv1%2F');
    expect(context.getProperty('s3_operation')).toBe('ListObjectsV2');
  });
});

