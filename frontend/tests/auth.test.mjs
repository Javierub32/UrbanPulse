import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { ApiError, apiRequest, setApiSession } from '../src/services/api-client.ts';
import { createSessionWriter, readStoredSession, passwordBytes, validateRegistration } from '../src/services/session.ts';

registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === './api-client' ? './api-client.ts' : specifier === '@/services/api-client' ? new URL('../src/services/api-client.ts', import.meta.url).href : specifier, context);
} });
const authService = await import('../src/services/auth-service.ts');
const webStorage = await import('../src/services/token-storage.ts');
const { getIncidentDetail } = await import('../src/pages/incident-detail/services/incident-detail-service.ts');
const { getIncidentAttachments, getAttachmentBlob, getAttachmentSource } = await import('../src/pages/incident-detail/services/incident-detail-service.ts');

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;
afterEach(() => { globalThis.fetch = originalFetch; globalThis.window = originalWindow; setApiSession(null); });

test('consulta el detalle con la sesión y transmite errores', async () => {
  setApiSession('token');
  globalThis.fetch = async (url, options) => {
    assert.ok(url.endsWith('/api/incidents/incident-id'));
    assert.equal(options.headers.get('Authorization'), 'Bearer token');
    return Response.json({ id: 'incident-id', history: [] });
  };
  assert.deepEqual(await getIncidentDetail('incident-id'), { id: 'incident-id', history: [] });
  globalThis.fetch = async () => Response.json({ detail: 'No encontrada' }, { status: 404 });
  await assert.rejects(getIncidentDetail('incident-id'), error => error instanceof ApiError && error.status === 404);
});

test('lista y descarga adjuntos privados con la sesión y sin exponer la ruta de MinIO', async () => {
  setApiSession('token');
  const attachment = { id: 'photo-id', type: 'PHOTO', name: 'calle.png', size: 4, contentType: 'image/png' };
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(options.headers.get('Authorization'), 'Bearer token');
    assert.equal(options.headers.get('Accept'), calls === 1 ? 'application/json' : '*/*');
    assert.ok(url.endsWith(calls === 1
      ? '/api/incidents/incident-id/attachments'
      : '/api/incidents/incident-id/attachments/photo-id'));
    return calls === 1 ? Response.json([attachment])
      : new Response(new Uint8Array([1, 2, 3, 4]), { headers: { 'Content-Type': 'image/png' } });
  };
  assert.deepEqual(await getIncidentAttachments('incident-id'), [attachment]);
  assert.deepEqual([...new Uint8Array(await (await getAttachmentBlob('incident-id', 'photo-id')).arrayBuffer())], [1, 2, 3, 4]);
  const source = getAttachmentSource('incident-id', 'photo-id', 'token');
  assert.ok(source.uri.endsWith('/api/incidents/incident-id/attachments/photo-id'));
  assert.deepEqual(source.headers, { Authorization: 'Bearer token' });
  assert.equal('url' in attachment, false);
});

test('un adjunto inaccesible no se convierte en imagen y mantiene el error 404', async () => {
  setApiSession('token');
  globalThis.fetch = async () => Response.json({ detail: 'No encontrada' }, { status: 404 });
  await assert.rejects(getIncidentAttachments('incident-id'), error => error instanceof ApiError && error.status === 404);
  await assert.rejects(getAttachmentBlob('incident-id', 'photo-id'), error => error instanceof ApiError && error.status === 404);
});

test('restaura solo credenciales válidas que todavía no hayan caducado', () => {
  assert.equal(readStoredSession(null), null);
  assert.equal(readStoredSession('{'), null);
  assert.equal(readStoredSession(JSON.stringify({ accessToken: 'abc', expiresAt: Date.now() - 1 })), null);
  assert.equal(readStoredSession(JSON.stringify({ accessToken: '', expiresAt: Date.now() + 10000 })), null);
  const session = { accessToken: 'abc', expiresAt: Date.now() + 10000 };
  assert.deepEqual(readStoredSession(JSON.stringify(session)), session);
});

test('valida confirmación, longitud Unicode y límite real de BCrypt', () => {
  assert.equal(passwordBytes('á'.repeat(36)), 72);
  assert.equal(passwordBytes('😀'.repeat(18)), 72);
  assert.deepEqual(validateRegistration(' Ana ', ' ana@example.com ', ' password ', ' password '), {});
  assert.ok(validateRegistration('', 'mal', '123', '456').name);
  assert.ok(validateRegistration('Ana', 'mal', '123', '456').email);
  assert.ok(validateRegistration('Ana', 'a@example.com', '😀'.repeat(4), '😀'.repeat(4)).password);
  assert.ok(validateRegistration('Ana', 'a@example.com', 'á'.repeat(37), 'á'.repeat(37)).password);
  assert.ok(validateRegistration('Ana', 'a@example.com', 'password1', 'password2').confirmation);
});

test('adjunta Bearer a peticiones privadas y no lo envía al login', async () => {
  const headers = [];
  globalThis.fetch = async (_url, options) => { headers.push(options.headers); return Response.json({ ok: true }); };
  setApiSession('token');
  await apiRequest('/api/auth/me');
  await apiRequest('/api/auth/login', { method: 'POST', body: '{}' }, false);
  assert.equal(headers[0].get('Authorization'), 'Bearer token');
  assert.equal(headers[1].get('Authorization'), null);
});

test('un 403 mantiene la sesión y un 401 la cierra', async () => {
  let expired = 0;
  setApiSession('token', () => expired++);
  globalThis.fetch = async () => Response.json({ detail: 'Sin permiso' }, { status: 403 });
  await assert.rejects(apiRequest('/private'), error => error instanceof ApiError && error.status === 403);
  assert.equal(expired, 0);
  globalThis.fetch = async () => Response.json({ detail: 'Caducado' }, { status: 401 });
  await assert.rejects(apiRequest('/private'), error => error.status === 401);
  assert.equal(expired, 1);
});

test('los fallos de red permiten reintentar sin borrar la sesión', async () => {
  let expired = false;
  setApiSession('token', () => { expired = true; });
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(apiRequest('/private'), error => error.status === 0);
  assert.equal(expired, false);
  globalThis.fetch = async (_url, options) => Response.json({ token: options.headers.get('Authorization') });
  assert.deepEqual(await apiRequest('/private'), { token: 'Bearer token' });
});

test('convierte los errores de validación del backend en errores por campo', async () => {
  globalThis.fetch = async () => Response.json({ detail: 'Revisa los campos', errors: [{ field: 'email', message: 'Correo no válido' }] }, { status: 400 });
  await assert.rejects(apiRequest('/register', {}, false), error => error.fields.email === 'Correo no válido');
});

test('una respuesta antigua no cierra la sesión de la cuenta siguiente', async () => {
  let finish;
  let expired = false;
  setApiSession('old-token');
  globalThis.fetch = () => new Promise(resolve => { finish = resolve; });
  const previous = apiRequest('/private');
  setApiSession('new-token', () => { expired = true; });
  finish(Response.json({ detail: 'Caducado' }, { status: 401 }));
  await assert.rejects(previous);
  assert.equal(expired, false);
});

test('descarta también los datos de una petición antigua que termina con éxito', async () => {
  let finish;
  setApiSession('old-token');
  globalThis.fetch = () => new Promise(resolve => { finish = resolve; });
  const previous = apiRequest('/api/auth/me');
  setApiSession('new-token');
  finish(Response.json({ id: 'cuenta anterior' }));
  await assert.rejects(previous, error => error.status === 0 && /sesión ha cambiado/.test(error.message));
});

test('login y registro usan su contrato público y conservan la contraseña', async () => {
  const calls = [];
  const user = { id: 'id', name: 'Ana', email: 'ana@example.com', role: 'CITIZEN' };
  const session = { accessToken: 'jwt', tokenType: 'Bearer', expiresIn: 900, user };
  setApiSession('otra-sesion');
  globalThis.fetch = async (url, options) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
    return Response.json(url.endsWith('/register') ? user : session);
  };
  assert.deepEqual(await authService.signIn(' ana@example.com ', ' password '), session);
  assert.deepEqual(await authService.signUp({ name: ' Ana ', email: ' ana@example.com ', password: ' password ' }), user);
  assert.deepEqual(calls[0].body, { email: 'ana@example.com', password: ' password ' });
  assert.deepEqual(calls[1].body, { name: 'Ana', email: 'ana@example.com', password: ' password ' });
  assert.ok(calls.every(call => !call.headers.has('Authorization')));
  await apiRequest('/public', { headers: { Authorization: 'Bearer accidental' } }, false);
  assert.equal(calls[2].headers.has('Authorization'), false);
});

test('credenciales incorrectas y correo duplicado conservan sus mensajes', async () => {
  globalThis.fetch = async () => Response.json({ message: 'Credenciales inválidas' }, { status: 401 });
  await assert.rejects(authService.signIn('ana@example.com', 'incorrecta'), error => error.status === 401 && error.message === 'Credenciales inválidas');
  globalThis.fetch = async () => Response.json({ detail: 'El email ya está registrado.' }, { status: 409 });
  await assert.rejects(authService.signUp({ name: 'Ana', email: 'ana@example.com', password: 'password' }), error => error.status === 409 && /registrado/.test(error.message));
});

test('recupera y borra la credencial de la pestaña sin almacenar contraseñas', async () => {
  const data = new Map();
  globalThis.window = { sessionStorage: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  } };
  assert.equal(await webStorage.getSession(), null);
  const saved = { accessToken: 'jwt', expiresAt: Date.now() + 900000 };
  await webStorage.saveSession(JSON.stringify(saved));
  assert.deepEqual(readStoredSession(await webStorage.getSession()), saved);
  await webStorage.removeSession();
  assert.equal(await webStorage.getSession(), null);
});

test('propaga los fallos de almacenamiento para permitir reintentar', async () => {
  globalThis.window = { get sessionStorage() { throw new Error('almacenamiento bloqueado'); } };
  await assert.rejects(webStorage.getSession());
  await assert.rejects(webStorage.saveSession('sesion'));
  await assert.rejects(webStorage.removeSession());
});

test('un guardado antiguo termina antes del logout y nunca borra la cuenta nueva', async () => {
  let release;
  let value;
  let version = 1;
  const write = createSessionWriter(async next => {
    if (next === 'anterior') await new Promise(resolve => { release = resolve; });
    value = next;
  });
  const first = write('anterior', () => version === 1);
  await Promise.resolve();
  version = 2;
  const logout = write(null, () => version === 2);
  version = 3;
  const latest = write('nueva', () => version === 3);
  release();
  await Promise.all([first, logout, latest]);
  assert.equal(value, 'nueva');
  await write(null, () => version === 3);
  assert.equal(value, null);
});

test('una escritura fallida no bloquea un nuevo intento de logout', async () => {
  let attempts = 0;
  let value = 'token';
  const write = createSessionWriter(async next => {
    if (++attempts === 1) throw new Error('dispositivo bloqueado');
    value = next;
  });
  await assert.rejects(write(null, () => true));
  await write(null, () => true);
  assert.equal(value, null);
});

test('otro intento de login limpia un guardado anterior aunque sus credenciales fallen', async () => {
  let release;
  let value = null;
  let version = 1;
  const write = createSessionWriter(async next => {
    if (next === 'sesion anterior') await new Promise(resolve => { release = resolve; });
    value = next;
  });
  const oldSave = write('sesion anterior', () => version === 1);
  await Promise.resolve();
  version = 2;
  const prepareLogin = write(null, () => version === 2);
  release();
  await Promise.all([oldSave, prepareLogin]);
  globalThis.fetch = async () => Response.json({ message: 'Credenciales inválidas' }, { status: 401 });
  await assert.rejects(authService.signIn('otra@example.com', 'incorrecta'));
  assert.equal(value, null);
});


test('el formulario de incidencias usa Bearer y no envía un usuario de prueba', async () => {
  const { createIncident } = await import('../src/pages/report/services/report-service.ts');
  const incident = { title: 'Farola', description: 'Apagada', category: 'STREET_LIGHTING', latitude: 40.4, longitude: -3.7 };
  setApiSession('token-ciudadano');
  globalThis.fetch = async (url, options) => {
    assert.ok(url.endsWith('/api/incidents/create'));
    assert.equal(options.headers.get('Authorization'), 'Bearer token-ciudadano');
    assert.deepEqual(JSON.parse(options.body), incident);
    return Response.json({ id: 'incidencia' }, { status: 201 });
  };
  assert.deepEqual(await createIncident(incident), { id: 'incidencia' });
});

test('el listado envía filtros y continúa con el cursor opaco del servidor', async () => {
  const { getIncidentPage, incidentSearch } = await import('../src/services/incidents-service.ts');
  const search = incidentSearch({ size: 12, statuses: ['REPORTED', 'REOPENED'], query: ' Málaga ', priority: 'HIGH', district: 'Centro', department: 'Servicios urbanos', includeTotal: true });
  const first = { items: [{ id: '1' }], nextPageToken: 'opaque+/=', totalElements: 2 };
  const second = { items: [{ id: '2' }], nextPageToken: null, totalElements: null };
  const caller = new AbortController();
  setApiSession('token-ciudadano');
  globalThis.fetch = async (url, options) => {
    const request = new URL(url);
    assert.equal(request.pathname, '/api/incidents');
    assert.equal(options.headers.get('Authorization'), 'Bearer token-ciudadano');
    assert.deepEqual(request.searchParams.getAll('status'), ['REPORTED', 'REOPENED']);
    assert.equal(request.searchParams.get('q'), 'Málaga');
    assert.equal(request.searchParams.get('priority'), 'HIGH');
    assert.equal(request.searchParams.get('district'), 'Centro');
    assert.equal(request.searchParams.get('department'), 'Servicios urbanos');
    assert.equal(request.searchParams.get('size'), '12');
    if (request.searchParams.has('pageToken')) {
      assert.equal(request.searchParams.get('pageToken'), first.nextPageToken);
      assert.equal(request.searchParams.has('includeTotal'), false);
      return Response.json(second);
    }
    assert.equal(request.searchParams.get('includeTotal'), 'true');
    return Response.json(first);
  };
  const page = await getIncidentPage(search, null, caller.signal);
  assert.deepEqual(page, first);
  assert.deepEqual(await getIncidentPage(search, page.nextPageToken, caller.signal), second);
});

test('el listado cancela la petición cuando la pantalla deja de estar activa', async () => {
  const { getIncidentPage, incidentSearch } = await import('../src/services/incidents-service.ts');
  const caller = new AbortController();
  let requestSignal;
  globalThis.fetch = (_url, options) => new Promise((_resolve, reject) => {
    requestSignal = options.signal;
    options.signal.addEventListener('abort', () => reject(new Error('abortada')), { once: true });
  });
  const request = getIncidentPage(incidentSearch({}), null, caller.signal);
  caller.abort();
  assert.equal(requestSignal.aborted, true);
  await assert.rejects(request, error => error instanceof ApiError && error.status === 0);
});

test('consulta las opciones reales de los filtros con la sesión del operador', async () => {
  const { getIncidentFilterOptions } = await import('../src/services/incidents-service.ts');
  setApiSession('token-operador');
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/incidents/filter-options');
    assert.equal(options.headers.get('Authorization'), 'Bearer token-operador');
    return Response.json({ districts: ['Centro'], departments: ['Servicios urbanos'] });
  };
  assert.deepEqual(await getIncidentFilterOptions(new AbortController().signal), {
    districts: ['Centro'], departments: ['Servicios urbanos'],
  });
});

test('los comentarios internos usan la sesión y preservan el contenido enviado', async () => {
  const { getIncidentComments, createIncidentComment } = await import('../src/services/incident-comments.ts');
  setApiSession('token-personal');
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/incidents/incident-1/comments');
    assert.equal(options.headers.get('Authorization'), 'Bearer token-personal');
    if (options.method === 'POST') {
      assert.deepEqual(JSON.parse(options.body), { body: 'Revisado por el equipo' });
      return Response.json({ id: 'comment-1', body: 'Revisado por el equipo' }, { status: 201 });
    }
    return Response.json([]);
  };
  const controller = new AbortController();
  assert.deepEqual(await getIncidentComments('incident-1', controller.signal), []);
  assert.equal((await createIncidentComment('incident-1', 'Revisado por el equipo', controller.signal)).id, 'comment-1');
});

test('la actividad usa la sesión y transmite errores de acceso', async () => {
  const { getIncidentActivity } = await import('../src/services/incident-activity.ts');
  setApiSession('token-personal');
  globalThis.fetch = async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/incidents/incident-1/activity');
    assert.equal(options.headers.get('Authorization'), 'Bearer token-personal');
    return Response.json([{ id: 'status:1', type: 'INCIDENT_VALIDATED' }]);
  };
  assert.equal((await getIncidentActivity('incident-1'))[0].type, 'INCIDENT_VALIDATED');
  globalThis.fetch = async () => Response.json({ detail: 'No accesible' }, { status: 404 });
  await assert.rejects(getIncidentActivity('incident-1'), error => error instanceof ApiError && error.status === 404);
});

test('el ciudadano responde a la solicitud con la sesión y sin cambiar el estado local', async () => {
  const { getPendingInformation, respondToInformation } = await import('../src/services/incident-workflow.ts');
  setApiSession('token-ciudadano');
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer token-ciudadano');
    if (options.method === 'POST') {
      assert.equal(new URL(url).pathname, '/api/incidents/incident-1/information-request/response');
      assert.deepEqual(JSON.parse(options.body), { requestId: 'req-1', response: 'Entrada norte' });
      return new Response(null, { status: 204 });
    }
    return Response.json({ id: 'req-1', reason: 'Indica la entrada' });
  };
  assert.equal((await getPendingInformation('incident-1')).reason, 'Indica la entrada');
  assert.equal(await respondToInformation('incident-1', 'req-1', 'Entrada norte'), null);
});

test('el técnico utiliza el identificador de asignación y conserva el motivo enviado', async () => {
  const { getTechnicianAssignments, performTechnicianAction } = await import('../src/services/incident-workflow.ts');
  setApiSession('token-tecnico');
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer token-tecnico');
    if (options.method === 'POST') {
      assert.equal(new URL(url).pathname, '/api/technician/assignments/assignment-1/resolve');
      assert.deepEqual(JSON.parse(options.body), { description: 'Reparación completada' });
      return new Response(null, { status: 204 });
    }
    return Response.json([{ id: 'assignment-1', incidentId: 'incident-1', status: 'IN_PROGRESS' }]);
  };
  assert.equal((await getTechnicianAssignments())[0].id, 'assignment-1');
  assert.equal(await performTechnicianAction('assignment-1', 'resolve', 'Reparación completada'), null);
});

test('las acciones de verificación y reasignación usan rutas y motivos del operador', async () => {
  const { submitReview } = await import('../src/pages/admin-dashboard/review-service.ts');
  setApiSession('token-operador');
  const observed = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer token-operador');
    observed.push({ path: new URL(url).pathname, body: options.body ? JSON.parse(options.body) : null });
    return new Response(null, { status: 204 });
  };
  await submitReview('incident-1', { action: 'reassign', body: { departmentId: 'department-1', technicianId: 'technician-1' } });
  await submitReview('incident-1', { action: 'withdraw', body: { assignmentId: 'assignment-1', reason: 'Sin recursos' } });
  await submitReview('incident-1', { action: 'cancel-information', body: { requestId: 'request-1', reason: 'Ya no hace falta' } });
  await submitReview('incident-1', { action: 'reopen', body: { reason: 'Sigue averiada' } });
  await submitReview('incident-1', { action: 'close' });
  assert.deepEqual(observed, [
    { path: '/api/operator/assignments/incident-1/reassign', body: { departmentId: 'department-1', technicianId: 'technician-1' } },
    { path: '/api/operator/assignments/incident-1/withdraw', body: { assignmentId: 'assignment-1', reason: 'Sin recursos' } },
    { path: '/api/operator/reviews/incident-1/information-request/request-1/cancel', body: { reason: 'Ya no hace falta' } },
    { path: '/api/operator/incidents/incident-1/reopen', body: { reason: 'Sigue averiada' } },
    { path: '/api/operator/incidents/incident-1/close', body: null },
  ]);
});
