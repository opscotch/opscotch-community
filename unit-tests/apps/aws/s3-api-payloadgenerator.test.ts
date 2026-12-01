import { createHash } from 'node:crypto';
import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/aws/s3-api-payloadgenerator.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

const sha256Hex = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

describe('apps/aws/s3-api-payloadgenerator', () => {
  it('builds PutObject method, body, content hash, and If-None-Match', async () => {
    const body = JSON.stringify({ schemaVersion: 1, checksumHex: 'abc' });
    const context = createJavascriptContext({
      body: JSON.stringify({
        operationName: 'PutObject',
        body: {
          Bucket: 'example-bucket',
          Key: 'state/v1/a.json',
          Body: body,
          ContentType: 'application/json',
          IfNoneMatch: '*',
        },
      }),
      headers: {
        'Old-Header': 'remove-me',
      },
    });

    await suite.run('resource', { context });

    expect(context.__method).toBe('PUT');
    expect(context.getProperty('method')).toBe('PUT');
    expect(context.getProperty('s3_operation')).toBe('PutObject');
    expect(context.getHeader('Old-Header')).toBe(null);
    expect(context.getHeader('Content-Type')).toBe('application/json');
    expect(context.getHeader('If-None-Match')).toBe('*');
    expect(context.getHeader('x-amz-content-sha256')).toBe(sha256Hex(body));
    expect(context.getBody()).toBe(body);
  });

  it('builds GetObject as GET with empty payload hash', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({
        operationName: 'GetObject',
        body: { Bucket: 'example-bucket', Key: 'k' },
      }),
    });

    await suite.run('resource', { context });

    expect(context.__method).toBe('GET');
    expect(context.getProperty('method')).toBe('GET');
    expect(context.getHeader('x-amz-content-sha256')).toBe(sha256Hex(''));
    expect(context.getBody()).toBe('');
  });

  it('PutObject prefers BodyBase64 for binary payloads', async () => {
    const raw = Buffer.from([0, 1, 2, 255, 10]);
    const bodyBase64 = raw.toString('base64');
    const context = createJavascriptContext({
      body: JSON.stringify({
        operationName: 'PutObject',
        body: {
          Bucket: 'metrics-bucket',
          Key: 'metrics/year=2023/month=11/day=14/part-a.parquet',
          BodyBase64: bodyBase64,
          ContentType: 'application/octet-stream',
        },
      }),
    });

    await suite.run('resource', { context });

    expect(context.__method).toBe('PUT');
    expect(context.getHeader('Content-Type')).toBe('application/octet-stream');
    expect(context.getHeader('x-amz-content-sha256')).toBe(
      createHash('sha256').update(raw).digest('hex'),
    );
  });
});
