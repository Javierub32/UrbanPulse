import { apiRequest } from '@/services/api-client';

export type IncidentComment = { id: string; authorId: string; authorName: string | null; body: string; createdAt: string };

export function getIncidentComments(id: string, signal: AbortSignal) {
  return apiRequest<IncidentComment[]>(`/api/incidents/${encodeURIComponent(id)}/comments`, { signal });
}

export function createIncidentComment(id: string, body: string, signal: AbortSignal) {
  return apiRequest<IncidentComment>(`/api/incidents/${encodeURIComponent(id)}/comments`, {
    method: 'POST', body: JSON.stringify({ body }), signal,
  });
}
