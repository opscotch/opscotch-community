import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const resource = path.resolve(import.meta.dirname, '../../../resources/apps/opscotch-elasticbeat-receiver/bulk-ingest.js');

const suite = createResourceSuite({
  resources: [{ id: 'resource', resource }],
});

describe('bulk-ingest', () => {
  it('parses NDJSON bulk pairs, ACKs success, and fans out asynchronously', async () => {
    const ndjson = [
      JSON.stringify({ index: { _index: 'logs-test', _id: '1' } }),
      JSON.stringify({ message: 'hello', 'agent.type': 'filebeat' }),
      JSON.stringify({ create: { _index: 'metrics-test' } }),
      JSON.stringify({ cpu: 0.42 }),
      '',
    ].join('\n');

    const forgetCalls = [];
    const context = createJavascriptContext({
      body: ndjson,
      data: {
        debug_log: false,
        fanoutTargets: [
          { deploymentAccessId: 'sample-sink', stepId: 'receive-beat-event' },
          { deploymentAccessId: 'other-app', stepId: 'ingest' },
        ],
      },
      sendToStepAndForget: (call) => {
        forgetCalls.push(call);
      },
    });

    await suite.run('resource', { context });

    const response = JSON.parse(context.getBody() || '{}');
    expect(response.errors).toBe(false);
    expect(response.items).toHaveLength(2);
    expect(response.items[0].index._index).toBe('logs-test');
    expect(response.items[0].index.status).toBe(201);
    expect(response.items[1].create._index).toBe('metrics-test');
    expect(context.getProperty('status_code')).toBe('200');

    expect(forgetCalls).toHaveLength(4);
    const first = JSON.parse(forgetCalls[0].body);
    expect(first.source).toBe('elasticbeat-receiver');
    expect(first.index).toBe('logs-test');
    expect(first.opType).toBe('index');
    expect(first.id).toBe('1');
    expect(first.doc.message).toBe('hello');
    expect(forgetCalls[0].deploymentAccessId).toBe('sample-sink');
    expect(forgetCalls[0].stepName).toBe('receive-beat-event');
    expect(forgetCalls[1].deploymentAccessId).toBe('other-app');
    expect(context.__metrics).toEqual([
      { args: ['elasticbeat_receiver.bulk.requests', 1] },
      { args: ['elasticbeat_receiver.bulk.documents.index', 1] },
      { args: ['elasticbeat_receiver.fanout.attempts', 1] },
      { args: ['elasticbeat_receiver.fanout.attempts', 1] },
      { args: ['elasticbeat_receiver.bulk.documents.create', 1] },
      { args: ['elasticbeat_receiver.fanout.attempts', 1] },
      { args: ['elasticbeat_receiver.fanout.attempts', 1] },
    ]);
  });

  it('handles delete actions without a document line', async () => {
    const ndjson = [
      JSON.stringify({ delete: { _index: 'logs-test', _id: 'abc' } }),
      '',
    ].join('\n');

    const forgetCalls = [];
    const context = createJavascriptContext({
      body: ndjson,
      data: {
        fanoutTargets: [{ deploymentAccessId: 'sample-sink', stepId: 'receive-beat-event' }],
      },
      sendToStepAndForget: (call) => {
        forgetCalls.push(call);
      },
    });

    await suite.run('resource', { context });

    const response = JSON.parse(context.getBody() || '{}');
    expect(response.items).toHaveLength(1);
    expect(response.items[0].delete.status).toBe(200);
    expect(forgetCalls).toHaveLength(1);
    const envelope = JSON.parse(forgetCalls[0].body);
    expect(envelope.opType).toBe('delete');
    expect(envelope.doc).toBeNull();
  });
});
