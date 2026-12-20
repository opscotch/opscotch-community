import path from 'node:path';
import { createJavascriptContext, createResourceSuite } from '@opscotch/resource-testkit';
import { describe, expect, it } from 'vitest';

const communityResourcesRoot = path.resolve(import.meta.dirname, '../../../resources');
const resourcesRoot = path.resolve(communityResourcesRoot, 'apps/opscotch-omad-metrics-exposer');
const stubListWindow = path.resolve(import.meta.dirname, '_helpers/stub-list-window.js');
const stubDecodeFragment = path.resolve(import.meta.dirname, '_helpers/stub-decode-fragment.js');

const suite = createResourceSuite({
  resourceDirs: [communityResourcesRoot, resourcesRoot],
  resources: [{ id: 'expose-metrics', resource: path.join(resourcesRoot, 'expose-metrics.js') }],
  deployments: {
    'metric-store-read': {
      resources: [
        { id: 'list-window', resource: stubListWindow },
        { id: 'decode-fragment', resource: stubDecodeFragment },
      ],
    },
  },
});

const data = {
  fileAccessId: 'metric-store-data',
  storeAccessId: 'metric-store-read',
  listWindowStepId: 'list-window',
  decodeStepId: 'decode-fragment',
  metricsRoot: 'metrics',
};

/** Agreed omad-ui polling contract, including stored names that contain '.'. */
const agreedMetricName = /^[a-zA-Z_:][a-zA-Z0-9_:.-]*$/;
const agreedLabelName = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function parseAgreedPoller(payload: string) {
  if (!payload.trim()) throw new Error('empty metrics payload');
  const metrics: Array<{ name: string; value: number; labels: Record<string, string>; timestamp?: number }> = [];
  for (const rawLine of payload.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^([a-zA-Z_:][a-zA-Z0-9_:.-]*)(?:\{([^}]*)\})?\s+([^\s]+)(?:\s+(\d+))?$/.exec(line);
    if (!match || !agreedMetricName.test(match[1])) throw new Error('malformed Prometheus text');
    const labels: Record<string, string> = {};
    if (match[2]) {
      for (const part of match[2].split(',')) {
        const label = /^([a-zA-Z_][a-zA-Z0-9_]*)="((?:\\.|[^"\\])*)"$/.exec(part);
        if (!label || !agreedLabelName.test(label[1])) throw new Error('invalid metric labels');
        labels[label[1]] = label[2];
      }
    }
    const timestamp = match[4] === undefined ? undefined : Number(match[4]);
    metrics.push({ name: match[1], value: Number(match[3]), labels, ...(timestamp === undefined ? {} : { timestamp }) });
  }
  if (!metrics.length) throw new Error('no metric samples');
  return metrics;
}

function fragmentBody(rows: unknown[]) {
  return JSON.stringify({ rows });
}

function memoryStore(files: Record<string, string>) {
  const writes: string[] = [];
  return {
    writes,
    files: {
      list(prefix = '') {
        const names = new Set<string>();
        for (const key of Object.keys(files)) {
          if (prefix && key !== prefix && !key.startsWith(prefix.endsWith('/') ? prefix : prefix + '/')) continue;
          const rest = prefix ? key.slice(prefix.length).replace(/^\//, '') : key;
          const name = rest.split('/')[0];
          if (name) names.add(name);
        }
        return JSON.stringify([...names].sort().map((name) => {
          const child = prefix ? `${prefix}/${name}` : name;
          const isFile = Object.prototype.hasOwnProperty.call(files, child);
          return { name, type: isFile ? 'FILE' : 'DIRECTORY' };
        }));
      },
      reader(key: string) {
        const value = files[key];
        if (value == null) return null;
        return { readAll() { return value; } };
      },
      write(key: string) { writes.push('write:' + key); },
      writeBinary(key: string) { writes.push('writeBinary:' + key); },
      delete(key: string) { writes.push('delete:' + key); },
      move(key: string) { writes.push('move:' + key); },
    },
  };
}

async function expose(files: Record<string, string>) {
  const store = memoryStore(files);
  const context = createJavascriptContext({ data, files: store.files });
  await suite.run('expose-metrics', { context });
  if (context.isErrored()) {
    throw new Error(context.getFirstError(context.getAllErrors()) || 'expose-metrics errored');
  }
  return { context, writes: store.writes, body: context.getBody() || '' };
}

const olderKey = 'metrics/year=2023/month=11/day=14/part-old.parquet';
const newerKey = 'metrics/year=2023/month=11/day=15/part-new.parquet';

describe('opscotch-omad-metrics-exposer', () => {
  it('exposes a stored fragment as polling text, including a dotted metric name', async () => {
    const { context, body, writes } = await expose({
      [olderKey]: fragmentBody([
        {
          ts: 1700000100000,
          metric_name: 'cpu.utilisation',
          value: 12.5,
          metadata: JSON.stringify({ deploymentId: 'onprem', host: 'web-1', omad: { profile: 'host-gauge-high' } }),
          series_id: 'series-cpu',
        },
      ]),
    });

    expect(parseAgreedPoller(body)).toEqual([
      {
        name: 'cpu.utilisation',
        value: 12.5,
        labels: { deploymentId: 'onprem', host: 'web-1', series_id: 'series-cpu' },
        timestamp: 1700000100000,
      },
    ]);
    expect(context.getHeader('Content-Type')).toContain('text/plain');
    expect(context.getHeader('Access-Control-Allow-Origin')).toBe('*');
    expect(writes).toEqual([]);
    expect(context.__sendToStepCalls.map((call) => call.stepName)).toEqual([
      'list-window',
      'decode-fragment',
    ]);
  });

  it('keeps the latest sample when a series has more than one stored point', async () => {
    const { body, writes } = await expose({
      [olderKey]: fragmentBody([
        {
          ts: 1700000100000,
          metric_name: 'cpu.utilisation',
          value: 1,
          metadata: JSON.stringify({ deploymentId: 'onprem' }),
          series_id: 'series-cpu',
        },
      ]),
      [newerKey]: fragmentBody([
        {
          ts: 1700086500000,
          metric_name: 'cpu.utilisation',
          value: 9,
          metadata: JSON.stringify({ deploymentId: 'onprem' }),
          series_id: 'series-cpu',
        },
      ]),
    });

    expect(parseAgreedPoller(body)).toEqual([
      {
        name: 'cpu.utilisation',
        value: 9,
        labels: { deploymentId: 'onprem', series_id: 'series-cpu' },
        timestamp: 1700086500000,
      },
    ]);
    expect(writes).toEqual([]);
  });

  it('returns the documented empty-store body, which has no samples', async () => {
    const { body, writes, context } = await expose({});
    expect(body).toBe('# omad metric store has no samples\n');
    expect(() => parseAgreedPoller(body)).toThrow('no metric samples');
    expect(writes).toEqual([]);
    expect(context.__sendToStepCalls).toEqual([]);
  });
});
