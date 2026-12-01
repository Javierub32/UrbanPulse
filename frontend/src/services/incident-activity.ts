import { apiRequest } from '@/services/api-client';

export type IncidentActivity = {
  id: string;
  type: string;
  category: 'STATUS' | 'ACTION';
  occurredAt: string | null;
  actorName: string | null;
  actorRole: string | null;
  previousStatus: string | null;
  status: string | null;
  description: string | null;
  relatedResourceId: string | null;
};

export function getIncidentActivity(id: string, signal?: AbortSignal) {
  return apiRequest<IncidentActivity[]>(`/api/incidents/${encodeURIComponent(id)}/activity`, { signal });
}
