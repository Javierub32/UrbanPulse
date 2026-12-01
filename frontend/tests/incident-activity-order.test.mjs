import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInferredReport, orderIncidentActivity } from '../src/components/incident-activity-order.ts';

test('sitúa el reporte sin fecha auditada como origen y conserva la fecha indicada', () => {
  const edited = { id: 'status:1', type: 'INCIDENT_EDITED', occurredAt: '2026-11-27T10:16:00' };
  const validated = { id: 'status:2', type: 'INCIDENT_VALIDATED', occurredAt: '2026-11-27T10:17:00' };
  const report = { id: 'incident:1', type: 'INCIDENT_REPORTED', occurredAt: '2026-11-28T10:36:00' };
  const assigned = { id: 'status:3', type: 'ASSIGNMENT_CREATED', occurredAt: '2026-11-28T14:31:00' };
  const input = [edited, validated, report, assigned];

  assert.deepEqual(orderIncidentActivity(input).map(({ id }) => id), ['status:3', 'status:2', 'status:1', 'incident:1']);
  assert.equal(report.occurredAt, '2026-11-28T10:36:00');
  assert.deepEqual(input, [edited, validated, report, assigned]);
  assert.equal(isInferredReport(report), true);
});

test('mantiene el orden cronológico de un reporte auditado', () => {
  const report = { id: 'status:1', type: 'INCIDENT_REPORTED', occurredAt: '2026-11-28T10:36:00' };
  const edit = { id: 'status:2', type: 'INCIDENT_EDITED', occurredAt: '2026-11-28T10:40:00' };
  assert.deepEqual(orderIncidentActivity([report, edit]).map(({ id }) => id), ['status:2', 'status:1']);
  assert.equal(isInferredReport(report), false);
});

test('una reasignación muestra una sola acción sin ocultar cancelaciones independientes', () => {
  const cancelled = { id: 'status:1', type: 'ASSIGNMENT_CANCELLED', occurredAt: '2026-12-01T12:13:49.258766', actorName: 'Operador', actorRole: 'OPERATOR', description: 'Reasignación' };
  const reassigned = { id: 'status:2', type: 'INCIDENT_REASSIGNED', occurredAt: '2026-12-01T12:13:49.290348', actorName: 'Operador', actorRole: 'OPERATOR' };
  const independent = { id: 'status:3', type: 'ASSIGNMENT_CANCELLED', occurredAt: '2026-12-01T12:15:00', actorName: 'Operador', actorRole: 'OPERATOR', description: 'Reasignación' };
  const edit = { id: 'status:4', type: 'INCIDENT_EDITED', occurredAt: '2026-12-01T12:16:00', description: 'categoría' };
  assert.deepEqual(orderIncidentActivity([cancelled, reassigned, independent, edit]).map(({ id }) => id), ['status:4', 'status:3', 'status:2']);
});

test('conserva entradas cercanas de otra persona y cambios de datos distintos', () => {
  const cancelled = { id: 'status:1', type: 'ASSIGNMENT_CANCELLED', occurredAt: '2026-12-01T12:13:49', actorName: 'Una persona', description: 'Reasignación' };
  const reassigned = { id: 'status:2', type: 'INCIDENT_REASSIGNED', occurredAt: '2026-12-01T12:13:50', actorName: 'Otra persona' };
  const first = { id: 'status:3', type: 'INCIDENT_EDITED', occurredAt: '2026-12-01T12:14:00', description: 'categoría' };
  const second = { id: 'status:4', type: 'INCIDENT_EDITED', occurredAt: '2026-12-01T12:14:20', description: 'prioridad' };
  assert.deepEqual(orderIncidentActivity([cancelled, reassigned, first, second]).map(({ id }) => id), ['status:4', 'status:3', 'status:2', 'status:1']);
});

test('agrupa cancelaciones consecutivas de una misma reasignación y no oculta eventos sin autor o alejados', () => {
  const first = { id: 'status:1', type: 'ASSIGNMENT_CANCELLED', occurredAt: '2026-12-01T12:13:49', actorName: 'Operador', actorRole: 'OPERATOR', description: 'Reasignación' };
  const second = { ...first, id: 'status:2' };
  const reassigned = { id: 'status:3', type: 'INCIDENT_REASSIGNED', occurredAt: '2026-12-01T12:13:50', actorName: 'Operador', actorRole: 'OPERATOR' };
  assert.deepEqual(orderIncidentActivity([first, second, reassigned]).map(({ id }) => id), ['status:3']);
  assert.deepEqual(orderIncidentActivity([{ ...first, actorName: null }, reassigned]).map(({ id }) => id), ['status:3', 'status:1']);
  assert.deepEqual(orderIncidentActivity([{ ...first, occurredAt: '2026-12-01T12:13:40' }, reassigned]).map(({ id }) => id), ['status:3', 'status:1']);
});
