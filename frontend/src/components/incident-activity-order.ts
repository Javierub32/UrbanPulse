import type { IncidentActivity } from '@/services/incident-activity';

/** El registro sintético usa la fecha indicada de la incidencia, no una fecha de reporte auditada. */
export function isInferredReport(event: IncidentActivity) {
  return event.type === 'INCIDENT_REPORTED' && event.id.startsWith('incident:');
}

export function orderIncidentActivity(events: IncidentActivity[]) {
  const timestamp = (value: string | null) => value
    ? Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`)
    : NaN;
  const isReassignmentCancellation = (event: IncidentActivity, index: number) => {
    if (event.type !== 'ASSIGNMENT_CANCELLED' || event.description !== 'Reasignación' || !event.actorName) return false;
    let next = index + 1;
    while (next < events.length && events[next].type === 'ASSIGNMENT_CANCELLED' && events[next].description === 'Reasignación') next++;
    const reassignment = events[next];
    if (!reassignment || reassignment.type !== 'INCIDENT_REASSIGNED'
      || reassignment.actorName !== event.actorName || reassignment.actorRole !== event.actorRole) return false;
    const elapsed = timestamp(reassignment.occurredAt) - timestamp(event.occurredAt);
    return elapsed >= 0 && elapsed <= 5000;
  };
  const newestFirst = events.filter((event, index) => !isReassignmentCancellation(event, index)).reverse();
  return [...newestFirst.filter((event) => !isInferredReport(event)), ...newestFirst.filter(isInferredReport)];
}
