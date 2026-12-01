import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { CircleCheck, ClipboardList, MessageCircle, Pencil, RotateCcw, UserRound, Wrench } from 'lucide-react-native';

import { GlassAction } from '@/components/glass-action';
import { isInferredReport, orderIncidentActivity } from '@/components/incident-activity-order';
import { useTheme } from '@/hooks/use-theme';
import { getIncidentActivity, type IncidentActivity } from '@/services/incident-activity';

const statusLabels: Record<string, string> = {
  REPORTED: 'Reportada', VALIDATED: 'Validada', REJECTED: 'Rechazada', ASSIGNED: 'Asignada',
  IN_PROGRESS: 'En curso', RESOLVED: 'Resuelta', REOPENED: 'Reabierta', CLOSED: 'Cerrada',
};
const eventLabels: Record<string, string> = {
  INCIDENT_REPORTED: 'Incidencia reportada', INCIDENT_EDITED: 'Datos actualizados',
  INFORMATION_REQUESTED: 'Información solicitada', INFORMATION_PROVIDED: 'Información aportada', INFORMATION_REQUEST_CANCELLED: 'Solicitud de información cancelada',
  INCIDENT_VALIDATED: 'Incidencia validada', INCIDENT_REJECTED: 'Incidencia rechazada',
  ASSIGNMENT_CREATED: 'Trabajo asignado', ASSIGNMENT_ACCEPTED: 'Trabajo aceptado',
  ASSIGNMENT_REJECTED: 'Asignación rechazada', ASSIGNMENT_CANCELLED: 'Asignación cancelada',
  ASSIGNMENT_WITHDRAWN: 'Asignación retirada', INCIDENT_REASSIGNED: 'Trabajo reasignado',
  WORK_STARTED: 'Intervención iniciada', INCIDENT_RESOLVED: 'Intervención resuelta',
  INCIDENT_REOPENED: 'Incidencia reabierta', INCIDENT_CLOSED: 'Incidencia cerrada',
  COMMENT_ADDED: 'Comentario interno',
};
const roles: Record<string, string> = { CITIZEN: 'Ciudadano', OPERATOR: 'Operador', TECHNICIAN: 'Técnico', ADMINISTRATOR: 'Administrador', ANALYST: 'Analista' };

function title(event: IncidentActivity) {
  return eventLabels[event.type] ?? (event.status ? statusLabels[event.status] ?? event.status : 'Actividad registrada');
}

function date(value: string | null) {
  if (!value) return 'Fecha no disponible';
  const parsed = new Date(/[zZ]$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(parsed.getTime()) ? 'Fecha no disponible' : parsed.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}

function EventIcon({ event, color }: { event: IncidentActivity; color: string }) {
  const Icon = event.type === 'COMMENT_ADDED' ? MessageCircle
    : event.type === 'INCIDENT_EDITED' ? Pencil
      : event.type === 'INCIDENT_REOPENED' ? RotateCcw
        : event.type.startsWith('ASSIGNMENT') || event.type === 'INCIDENT_REASSIGNED' ? UserRound
          : event.type === 'WORK_STARTED' || event.type === 'INCIDENT_RESOLVED' ? Wrench
            : event.category === 'STATUS' ? CircleCheck : ClipboardList;
  return <Icon size={15} color={color} aria-hidden />;
}

export function IncidentActivityTimeline({ incidentId, revision = 0 }: { incidentId: string; revision?: number | string | null }) {
  const theme = useTheme();
  const [events, setEvents] = useState<IncidentActivity[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getIncidentActivity(incidentId, controller.signal).then((items) => {
      if (!controller.signal.aborted) { setEvents(items); setError(''); }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se ha podido cargar la actividad.');
    });
    return () => controller.abort();
  }, [incidentId, revision, attempt]);

  return <View style={styles.container}>
    {events === null && !error && <ActivityIndicator accessibilityLabel="Cargando historial" color={theme.accent} />}
    {!!error && <View style={styles.error}>
      <Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text>
      <GlassAction accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={styles.retry}>
        <Text style={{ color: theme.accent }}>Reintentar</Text>
      </GlassAction>
    </View>}
    {events?.length === 0 && <Text style={{ color: theme.muted }}>Todavía no hay actividad registrada.</Text>}
    {events && orderIncidentActivity(events).map((event, index) => <View key={event.id} style={styles.row}>
      <View style={styles.track} aria-hidden>
        <View style={[styles.icon, { backgroundColor: event.category === 'STATUS' ? theme.softAccent : theme.backgroundElement }]}>
          <EventIcon event={event} color={event.category === 'STATUS' ? theme.accent : theme.muted} />
        </View>
        {index < events.length - 1 && <View style={[styles.line, { backgroundColor: theme.line }]} />}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.ink, fontWeight: event.category === 'STATUS' ? '700' : '500' }]}>{title(event)}</Text>
        <Text style={[styles.meta, { color: theme.muted }]}>{isInferredReport(event) ? 'Fecha de reporte no disponible' : date(event.occurredAt)}</Text>
        {isInferredReport(event) && !!event.occurredAt && <Text style={[styles.meta, { color: theme.muted }]}>Fecha indicada para el suceso · {date(event.occurredAt)}</Text>}
        {!!event.description && <Text selectable style={[styles.description, { color: theme.ink }]}>{event.description}</Text>}
        {!!event.actorName && <Text style={[styles.meta, { color: theme.muted }]}>{event.actorName}{event.actorRole ? ` · ${roles[event.actorRole] ?? event.actorRole}` : ''}</Text>}
      </View>
    </View>)}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 0 }, row: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  track: { width: 27, alignItems: 'center' }, icon: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 1, marginVertical: 3 }, copy: { flex: 1, gap: 4, paddingBottom: 18 },
  title: { fontSize: 14, lineHeight: 19 }, meta: { fontSize: 12, lineHeight: 17 },
  description: { fontSize: 13, lineHeight: 19 }, error: { gap: 6 }, retry: { minHeight: 44, justifyContent: 'center' },
});
