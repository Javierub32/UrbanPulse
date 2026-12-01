import type { IncidentDetail } from '@/types/incidents';

export type ReviewDraft = { category: string; priority: string; latitude: string; longitude: string };

export function draftFrom(incident: IncidentDetail): ReviewDraft {
  return {
    category: incident.category ?? '',
    priority: incident.priority ?? '',
    latitude: incident.latitude == null ? '' : String(incident.latitude),
    longitude: incident.longitude == null ? '' : String(incident.longitude),
  };
}

function coordinate(value: string, limit: number) {
  if (!value.trim()) return null;
  const number = Number(value.trim().replace(',', '.'));
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

export function coordinates(latitude: string, longitude: string) {
  const lat = coordinate(latitude, 90);
  const lon = coordinate(longitude, 180);
  return lat != null && lon != null ? { latitude: lat, longitude: lon } : null;
}

function sameCoordinate(before: string, after: string, limit: number) {
  const value = coordinate(before, limit);
  return before.trim() === after.trim() || (value != null && value === coordinate(after, limit));
}

export function changedReviewFields(saved: ReviewDraft, draft: ReviewDraft) {
  return [
    ...(saved.category !== draft.category ? ['Categoría'] : []),
    ...(saved.priority !== draft.priority ? ['Prioridad'] : []),
    ...(!sameCoordinate(saved.latitude, draft.latitude, 90) || !sameCoordinate(saved.longitude, draft.longitude, 180)
      ? ['Ubicación']
      : []),
  ];
}

export function updateReviewDraft(saved: ReviewDraft, current: Partial<ReviewDraft> | null, patch: Partial<ReviewDraft>) {
  const draft = { ...current, ...patch };
  if (draft.category === saved.category) delete draft.category;
  if (draft.priority === saved.priority) delete draft.priority;
  if (draft.latitude != null && sameCoordinate(saved.latitude, draft.latitude, 90)) delete draft.latitude;
  if (draft.longitude != null && sameCoordinate(saved.longitude, draft.longitude, 180)) delete draft.longitude;
  return Object.keys(draft).length > 0 ? draft : null;
}
