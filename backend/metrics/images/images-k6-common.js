import http from 'k6/http';
import { check, fail } from 'k6';

const base = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');

const images = {
  png: {
    incidentId: '24b14688-97c7-45f6-bcda-61fbe0dfa6f1',
    title: '[PRUEBA 01] Bache en la calzada',
    filename: '145shots_so.png',
    mime: 'image/png',
    size: 2601088,
    expectedAttachments: 4,
  },
  jpg: {
    incidentId: '9fb953fc-a8dc-4680-91ad-23d039d66463',
    title: '[PRUEBA 02] Farola apagada',
    filename: 'Imagen de WhatsApp 2025-02-10 a las 18.17.36_d84a417b.jpg',
    mime: 'image/jpeg',
    size: 477565,
    expectedAttachments: 5,
  },
};

export const summaryTrendStats = ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'];
export const thresholds = {
  checks: ['rate==1'],
  http_req_failed: ['rate<0.01'],
};

function json(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function login() {
  const response = http.post(
    `${base}/api/auth/login`,
    JSON.stringify({
      email: __ENV.K6_EMAIL || 'ciudadano1@urbanpulse.invalid',
      password: __ENV.K6_PASSWORD || 'urbanpulse',
    }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'POST /api/auth/login' },
    },
  );
  const token = json(response)?.accessToken;
  if (!check(response, {
    'login HTTP 200 con token': (r) => r.status === 200 && Boolean(token),
  })) fail(`Login HTTP ${response.status}`);

  return { Authorization: `Bearer ${token}` };
}

function getImage(format) {
  const image = images[format];
  if (!Object.hasOwn(images, format)) fail('IMAGE_FORMAT debe ser png o jpg');
  return image;
}

function getIncident(image, headers) {
  const url = `${base}/api/incidents/${image.incidentId}`;
  const response = http.get(url, { headers, tags: { name: 'GET /api/incidents/{id}' } });
  const incident = json(response);
  if (!check(response, {
    'detalle HTTP 200 de la incidencia esperada': (r) =>
      r.status === 200 && incident?.id === image.incidentId && incident?.title === image.title,
  })) fail(`Detalle HTTP ${response.status}`);

  return `${url}/attachments`;
}

function listAttachments(url, headers) {
  const response = http.get(url, {
    headers,
    tags: { name: 'GET /api/incidents/{incidentId}/attachments' },
  });
  const attachments = json(response);
  if (!check(response, {
    'listado HTTP 200 con adjuntos': (r) => r.status === 200 && Array.isArray(attachments),
  })) fail(`Listado HTTP ${response.status}`);

  return attachments;
}

function findImages(image) {
  const headers = login();
  const url = getIncident(image, headers);
  const attachments = listAttachments(url, headers)
    .filter((item) =>
      item.id && item.name === image.filename &&
      item.contentType === image.mime && item.size === image.size,
    )
    .map((item) => ({ headers, url: `${url}/${item.id}`, size: image.size, mime: image.mime }));
  if (!check(attachments, {
    'figuran los adjuntos esperados': (items) => items.length >= image.expectedAttachments,
  })) fail(`Adjuntos coincidentes en ${image.incidentId}: ${attachments.length} de ${image.expectedAttachments} esperados`);

  return attachments;
}

export function setupDownload() {
  return findImages(getImage(__ENV.IMAGE_FORMAT || 'png'));
}

function downloadImage({ headers, url, size, mime }) {
  const response = http.get(url, {
    headers,
    responseType: 'binary',
    tags: { name: 'GET /api/incidents/{incidentId}/attachments/{attachmentId}' },
  });
  check(response, {
    'descarga HTTP 200 con el tipo y tamaño esperados': (r) =>
      r.status === 200 && r.headers['Content-Type'] === mime && r.body?.byteLength === size,
  });
}

export function downloadImages(attachments) {
  for (const attachment of attachments) {
    downloadImage(attachment);
  }
}

export function attachmentSmokeTest(format) {
  const image = getImage(format);

  return function () {
    downloadImages(findImages(image));
  };
}
