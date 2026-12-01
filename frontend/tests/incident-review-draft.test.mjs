import assert from 'node:assert/strict';
import test from 'node:test';

import {
  changedReviewFields,
  coordinates,
  updateReviewDraft,
} from '../src/pages/admin-dashboard/incident-review-draft.ts';

const saved = { category: 'PUBLIC_ROAD', priority: 'MEDIUM', latitude: '36.72', longitude: '-4.42' };

test('acumula los cambios de distintos controles y limpia el borrador al revertirlos', () => {
  const category = updateReviewDraft(saved, null, { category: 'CLEANING' });
  const priority = updateReviewDraft(saved, category, { priority: 'HIGH' });
  const location = updateReviewDraft(saved, priority, { latitude: '36,74', longitude: '-4.41' });

  assert.deepEqual(changedReviewFields(saved, { ...saved, ...location }), ['Categoría', 'Prioridad', 'Ubicación']);
  assert.deepEqual(updateReviewDraft(saved, location, { category: saved.category }), {
    priority: 'HIGH', latitude: '36,74', longitude: '-4.41',
  });
  assert.equal(updateReviewDraft(saved, location, saved), null);
});

test('normaliza coordenadas equivalentes y conserva las entradas inválidas hasta corregirlas', () => {
  assert.equal(updateReviewDraft(saved, null, { latitude: ' 36,720 ' }), null);
  assert.deepEqual(coordinates('36,74', '-4.41'), { latitude: 36.74, longitude: -4.41 });
  const invalid = updateReviewDraft(saved, null, { longitude: '' });
  assert.deepEqual(changedReviewFields(saved, { ...saved, ...invalid }), ['Ubicación']);
  assert.equal(coordinates(saved.latitude, invalid.longitude), null);
  assert.equal(coordinates('91', saved.longitude), null);
});

test('conserva solo las ediciones locales si se actualizan los demás campos', () => {
  const draft = updateReviewDraft(saved, null, { category: 'CLEANING' });
  const refreshed = { ...saved, priority: 'HIGH', latitude: '36.73' };

  assert.deepEqual({ ...refreshed, ...draft }, {
    category: 'CLEANING', priority: 'HIGH', latitude: '36.73', longitude: '-4.42',
  });
});
