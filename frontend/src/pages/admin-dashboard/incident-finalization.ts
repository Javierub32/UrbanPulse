import type { IncidentHistoryEntry } from '@/types/incidents';

export function finalizationDate(status: string | null, history: IncidentHistoryEntry[]): string | null {
  if (status !== 'RESOLVED' && status !== 'CLOSED') return null;
  return history.reduce<{ value: string; time: number } | null>((latest, entry) => {
    if (entry.status !== 'RESOLVED' || entry.previousStatus === 'RESOLVED' || !entry.changedAt) return latest;
    const value = entry.changedAt;
    const time = Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
    return Number.isFinite(time) && (!latest || time > latest.time) ? { value, time } : latest;
  }, null)?.value ?? null;
}
