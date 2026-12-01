import assert from 'node:assert/strict';
import test from 'node:test';
import { finalizationDate } from '../src/pages/admin-dashboard/incident-finalization.ts';

test('muestra la última resolución real solo si la incidencia sigue resuelta o cerrada', () => {
  const history = [
    { previousStatus: 'IN_PROGRESS', status: 'RESOLVED', changedAt: '2026-10-29T03:47:00' },
    { previousStatus: 'RESOLVED', status: 'RESOLVED', changedAt: '2026-10-30T10:00:00' },
    { previousStatus: 'RESOLVED', status: 'REOPENED', changedAt: '2026-11-01T10:00:00' },
    { previousStatus: 'IN_PROGRESS', status: 'RESOLVED', changedAt: '2026-11-03T11:00:00' },
    { previousStatus: 'RESOLVED', status: 'CLOSED', changedAt: '2026-11-04T11:00:00' },
  ];
  assert.equal(finalizationDate('RESOLVED', history), '2026-11-03T11:00:00');
  assert.equal(finalizationDate('CLOSED', history), '2026-11-03T11:00:00');
  assert.equal(finalizationDate('REOPENED', history), null);
  assert.equal(finalizationDate('RESOLVED', []), null);
});
