import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const routerResource = path.resolve(import.meta.dirname, '../../../resources/apps/opscotch-elasticbeat-receiver/router.js');
const clusterResource = path.resolve(import.meta.dirname, '../../../resources/apps/opscotch-elasticbeat-receiver/cluster-info.js');
const stubResource = path.resolve(import.meta.dirname, '../../../resources/apps/opscotch-elasticbeat-receiver/stub-ok.js');

const routerSuite = createResourceSuite({
  // Router unit tests stub sendToStep; do not require registered sibling ids.
  strictSiblings: false,
  resources: [{ id: 'resource', resource: routerResource }],
});

const clusterSuite = createResourceSuite({
  resources: [{ id: 'resource', resource: clusterResource }],
});

const stubSuite = createResourceSuite({
  resources: [{ id: 'resource', resource: stubResource }],
});

describe('cluster-info', () => {
  it('returns elasticsearch-shaped cluster metadata', async () => {
    const context = createJavascriptContext({
      data: {
        es: {
          clusterName: 'demo-cluster',
          nodeName: 'demo-node',
          version: '8.12.0',
          clusterUuid: 'demo-uuid',
        },
      },
    });

    await clusterSuite.run('resource', { context });

    const body = JSON.parse(context.getBody() || '{}');
    expect(body.cluster_name).toBe('demo-cluster');
    expect(body.name).toBe('demo-node');
    expect(body.version.number).toBe('8.12.0');
    expect(body.tagline).toBe('You Know, for Search');
    expect(context.getProperty('status_code')).toBe('200');
  });
});

describe('stub-ok', () => {
  it('returns green cluster health', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({ method: 'GET', path: '/_cluster/health' }),
    });

    await stubSuite.run('resource', { context });

    const body = JSON.parse(context.getBody() || '{}');
    expect(body.status).toBe('green');
    expect(context.getProperty('status_code')).toBe('200');
  });

  it('acknowledges template puts', async () => {
    const context = createJavascriptContext({
      body: JSON.stringify({ method: 'PUT', path: '/_index_template/filebeat-8.11.0' }),
    });

    await stubSuite.run('resource', { context });

    expect(JSON.parse(context.getBody() || '{}')).toEqual({ acknowledged: true });
  });
});

describe('router', () => {
  it('routes GET / to cluster-info', async () => {
    const context = createJavascriptContext({
      body: '',
      properties: {
        es_http_event: JSON.stringify({ method: 'GET', path: '/', body: '' }),
      },
      sendToStep: (call) => {
        expect(call.stepName).toBe('cluster-info');
        return {
          body: JSON.stringify({ ok: true }),
          properties: { status_code: '200', content_type: 'application/json' },
        };
      },
    });

    await routerSuite.run('resource', { context });

    expect(context.__sendToStepCalls).toHaveLength(1);
    expect(context.getProperty('status_code')).toBe('200');
    expect(context.getBody()).toBe(JSON.stringify({ ok: true }));
    expect(context.__metrics).toEqual([
      { args: ['elasticbeat_receiver.http.requests.GET', 1] },
      { args: ['elasticbeat_receiver.http.responses.200', 1] },
    ]);
  });

  it('routes POST /_bulk to bulk-ingest', async () => {
    const bulkBody = '{"index":{"_index":"x"}}\n{"a":1}\n';
    const context = createJavascriptContext({
      body: bulkBody,
      properties: {
        es_http_event: JSON.stringify({ method: 'POST', path: '/_bulk', body: bulkBody }),
      },
      sendToStep: (call) => {
        expect(call.stepName).toBe('bulk-ingest');
        expect(call.body).toBe(bulkBody);
        return {
          body: JSON.stringify({ took: 1, errors: false, items: [] }),
          properties: { status_code: '200', content_type: 'application/json' },
        };
      },
    });

    await routerSuite.run('resource', { context });

    expect(context.__sendToStepCalls[0].stepName).toBe('bulk-ingest');
    expect(context.__metrics).toEqual([
      { args: ['elasticbeat_receiver.http.requests.POST', 1] },
      { args: ['elasticbeat_receiver.http.responses.200', 1] },
    ]);
  });

  it('routes probes to stub-ok', async () => {
    const context = createJavascriptContext({
      body: '',
      properties: {
        es_http_event: JSON.stringify({ method: 'GET', path: '/_xpack', body: '' }),
      },
      sendToStep: (call) => {
        expect(call.stepName).toBe('stub-ok');
        expect(JSON.parse(call.body || '{}')).toEqual({ method: 'GET', path: '/_xpack' });
        return {
          body: '{}',
          properties: { status_code: '200', content_type: 'application/json' },
        };
      },
    });

    await routerSuite.run('resource', { context });

    expect(context.__sendToStepCalls[0].stepName).toBe('stub-ok');
  });

  it('returns 500 for a genuine handler failure', async () => {
    const context = createJavascriptContext({
      body: '',
      properties: {
        es_http_event: JSON.stringify({ method: 'GET', path: '/', body: '' }),
      },
      sendToStep: () => {
        throw new Error('handler unavailable');
      },
    });

    await routerSuite.run('resource', { context });

    expect(context.getProperty('status_code')).toBe('500');
    expect(JSON.parse(context.getBody() || '{}')).toEqual({
      error: 'handler unavailable',
    });
    expect(context.__metrics).toEqual([
      { args: ['elasticbeat_receiver.http.requests.GET', 1] },
      { args: ['elasticbeat_receiver.http.responses.500', 1] },
      { args: ['elasticbeat_receiver.http.errors', 1] },
    ]);
  });
});
