import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { registerHooks } from 'node:module';

globalThis.__DEV__ = true;
process.env.EXPO_PUBLIC_ATMOSPHERIC_API_URL = 'http://localhost:8082/';
registerHooks({ resolve(name, context, next) {
  return next(name === '@/services/api-client' ? new URL('../src/services/api-client.ts', import.meta.url).href : name, context);
} });
const { setApiSession } = await import('../src/services/api-client.ts');
const { getAtmosphere } = await import('../src/pages/incident-detail/services/atmospheric-service.ts');
const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; setApiSession(null); });

const row = { key: 'precipitation', value: '0', unit: 'mm', source: 'Open-Meteo', observedAt: null };
const load = () => getAtmosphere('abc', new AbortController().signal);

test('envía el token al servicio configurado y conserva el valor cero', async () => {
  setApiSession('demo');
  let request;
  globalThis.fetch = async (url, options) => {
    request = [url, options.headers.get('Authorization')];
    return Response.json({ incidentId: 'abc', status: 'COMPLETE', atmosphericData: [row] });
  };
  assert.deepEqual((await load()).readings, [row]);
  assert.deepEqual(request, ['http://localhost:8082/api/atmospheric-data/incidents/abc', 'Bearer demo']);
});

for (const status of ['PENDING', 'PARTIAL', 'UNAVAILABLE']) {
  test('muestra el estado ' + status, async () => {
    const atmosphericData = status === 'PARTIAL' ? [row] : [];
    globalThis.fetch = async () => Response.json({ incidentId: 'abc', status, atmosphericData });
    const data = await load();
    assert.ok(data.message);
    assert.deepEqual(data.readings, atmosphericData);
  });
}

for (const status of [401, 403, 404, 503]) {
  test('gestiona HTTP ' + status + ' sin cerrar sesión', async () => {
    let expired = false;
    setApiSession('demo', () => { expired = true; });
    globalThis.fetch = async () => Response.json({}, { status });
    const data = await load();
    assert.equal(expired, false);
    assert.equal(!!data.retryable, status === 503);
    assert.deepEqual(data.readings, []);
  });
}

test('descarta respuestas ajenas o mal formadas', async () => {
  for (const [incidentId, atmosphericData] of [['xyz', [row]], ['abc', [null]]]) {
    globalThis.fetch = async () => Response.json({ incidentId, status: 'COMPLETE', atmosphericData });
    assert.equal((await load()).retryable, true);
  }
});

test('interrumpe la espera a los seis segundos', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.fetch = (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const result = load();
  t.mock.timers.tick(6000);
  assert.equal((await result).retryable, true);
});

test('cancela la petición al salir del detalle', async () => {
  const controller = new AbortController();
  globalThis.fetch = (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const result = getAtmosphere('abc', controller.signal);
  controller.abort();
  await assert.rejects(result);
});

test('mantiene el flujo original en producción aunque exista una URL', async () => {
  globalThis.__DEV__ = false;
  try {
    const client = await import('../src/services/api-client.ts?production');
    assert.equal(client.atmosphericEnabled, false);
  } finally {
    globalThis.__DEV__ = true;
  }
});
