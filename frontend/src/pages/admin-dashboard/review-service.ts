import { apiRequest } from '@/services/api-client';

export type AssignmentDestination = {
  departmentId: string;
} & ({ teamId: string } | { technicianId: string });

export type AssignmentCatalogOption = {
  kind: 'DEPARTMENT' | 'TEAM' | 'TECHNICIAN';
  id: string;
  departmentId: string | null;
  name: string | null;
  assignedCount: number;
};

export function getAssignmentCatalog(signal: AbortSignal) {
  return apiRequest<AssignmentCatalogOption[]>('/api/operator/assignments/catalog', { signal });
}

export type ReviewCommand =
  | { action: 'edit'; body: { category: string; priority: string; latitude: number; longitude: number } }
  | { action: 'request-information' | 'reject' | 'reopen'; body: { reason: string } }
  | { action: 'withdraw'; body: { assignmentId: string; reason: string } }
  | { action: 'cancel-information'; body: { reason: string; requestId: string } }
  | { action: 'validate' | 'close' }
  | { action: 'assign' | 'reassign'; body: AssignmentDestination };

export function submitReview(id: string, command: ReviewCommand) {
  if (command.action === 'cancel-information') {
    return apiRequest<null>(`/api/operator/reviews/${encodeURIComponent(id)}/information-request/${encodeURIComponent(command.body.requestId)}/cancel`, {
      method: 'POST', body: JSON.stringify({ reason: command.body.reason }),
    });
  }
  if (command.action === 'assign') {
    return apiRequest<null>('/api/operator/assignments/' + encodeURIComponent(id), {
      method: 'POST',
      body: JSON.stringify(command.body),
    });
  }
  if (command.action === 'reassign' || command.action === 'withdraw') {
    return apiRequest<null>(`/api/operator/assignments/${encodeURIComponent(id)}/${command.action}`, {
      method: 'POST', body: JSON.stringify(command.body),
    });
  }
  if (command.action === 'close' || command.action === 'reopen') {
    return apiRequest<null>(`/api/operator/incidents/${encodeURIComponent(id)}/${command.action}`, {
      method: 'POST', body: 'body' in command ? JSON.stringify(command.body) : undefined,
    });
  }
  const body = 'body' in command ? JSON.stringify(command.body) : undefined;
  return apiRequest<null>(`/api/operator/reviews/${encodeURIComponent(id)}/${command.action}`, { method: 'POST', body });
}
