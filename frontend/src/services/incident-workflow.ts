import { apiRequest } from '@/services/api-client';

export type PendingInformation = { id: string; reason: string; requestedAt: string };
export type TechnicianAssignment = { id: string; incidentId: string; status: 'PENDING' | 'ACCEPTED' | 'IN_PROGRESS'; assignedAt: string | null };

export function getPendingInformation(id: string, signal?: AbortSignal) {
  return apiRequest<PendingInformation | null>(`/api/incidents/${encodeURIComponent(id)}/information-request`, { signal });
}

export function respondToInformation(id: string, requestId: string, response: string, signal?: AbortSignal) {
  return apiRequest<null>(`/api/incidents/${encodeURIComponent(id)}/information-request/response`, {
    method: 'POST', body: JSON.stringify({ requestId, response }), signal,
  });
}

export function getTechnicianAssignments(signal?: AbortSignal) {
  return apiRequest<TechnicianAssignment[]>('/api/technician/assignments', { signal });
}

export function performTechnicianAction(id: string, action: 'accept' | 'reject' | 'start' | 'resolve', text?: string, signal?: AbortSignal) {
  const body = action === 'reject' ? { reason: text } : action === 'resolve' ? { description: text } : undefined;
  return apiRequest<null>(`/api/technician/assignments/${encodeURIComponent(id)}/${action}`, {
    method: 'POST', body: body ? JSON.stringify(body) : undefined, signal,
  });
}
