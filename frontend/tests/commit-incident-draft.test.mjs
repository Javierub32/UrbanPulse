import assert from 'node:assert/strict';
import test from 'node:test';
import { commitIncidentDraft } from '../src/pages/admin-dashboard/commit-incident-draft.ts';

test('confirma los campos antes que la asignación y conserva el progreso ante errores', async () => {
  const calls = [];
  const fieldsSaved = () => calls.push('fields saved');
  const failedFields = await commitIncidentDraft({
    saveFields: async () => { calls.push('fields'); return false; },
    saveAssignment: async () => { calls.push('assignment'); return true; }, fieldsSaved,
  });
  assert.equal(failedFields, false);
  assert.deepEqual(calls, ['fields']);
  calls.length = 0;
  const failedAssignment = await commitIncidentDraft({
    saveFields: async () => { calls.push('fields'); return true; },
    saveAssignment: async () => { calls.push('assignment'); return false; }, fieldsSaved,
  });
  assert.equal(failedAssignment, false);
  assert.deepEqual(calls, ['fields', 'fields saved', 'assignment']);
  calls.length = 0;
  assert.equal(await commitIncidentDraft({ saveAssignment: async () => { calls.push('assignment'); return true; }, fieldsSaved }), true);
  assert.deepEqual(calls, ['assignment']);
});
