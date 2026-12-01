import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { GlassAction } from '@/components/glass-action';
import { GlassSurface } from '@/components/glass-surface';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api-client';
import { getPendingInformation, getTechnicianAssignments, performTechnicianAction, respondToInformation, type PendingInformation, type TechnicianAssignment } from '@/services/incident-workflow';

type Props = { incidentId: string; onChanged: () => void };

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return <GlassAction accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled}
    onPress={onPress} style={styles.button}>
    <Text style={{ color: theme.accent, fontWeight: '600' }}>{label}</Text>
  </GlassAction>;
}

export function CitizenInformationRequest({ incidentId, onChanged }: Props) {
  const theme = useTheme();
  const [pending, setPending] = useState<PendingInformation | null | undefined>();
  const [draft, setDraft] = useState<{ requestId: string; text: string }>();
  const response = draft && draft.requestId === pending?.id ? draft.text : '';
  const previousDraft = draft && draft.requestId !== pending?.id ? draft.text : '';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    getPendingInformation(incidentId, request.signal).then((value) => {
      if (!request.signal.aborted) { setPending(value); setError(''); setChanged(false); }
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudo consultar la solicitud.');
    }).finally(() => {
      if (!request.signal.aborted) setRefreshing(false);
    });
    return () => { request.abort(); controller.current = null; };
  }, [incidentId, attempt]);

  function refresh() {
    setRefreshing(true);
    setAttempt((value) => value + 1);
  }

  async function submit() {
    const signal = controller.current?.signal;
    if (!pending || !response.trim() || busy || changed || refreshing || !signal || signal.aborted) return;
    setBusy(true); setError('');
    try {
      await respondToInformation(incidentId, pending.id, response.trim(), signal);
      if (signal.aborted) return;
      setDraft(undefined); setPending(null); onChanged();
    } catch (cause) {
      if (signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 409) {
        setChanged(true);
        setError('La solicitud ha cambiado o ya fue respondida. Actualízala antes de enviar una respuesta.');
      } else {
        setError(cause instanceof Error ? cause.message : 'No se pudo enviar la respuesta.');
      }
    } finally { if (!signal.aborted) setBusy(false); }
  }

  if (pending === null && !error && !previousDraft) return null;
  return <View style={styles.section}>
    {pending === undefined && !error && <ActivityIndicator accessibilityLabel="Consultando solicitud de información" color={theme.accent} />}
    {pending && <>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.ink }]}>Necesitamos más información</Text>
      <Text selectable style={{ color: theme.ink }}>{pending.reason}</Text>
      <GlassSurface variant="clear" style={[styles.inputGlass, { backgroundColor: theme.glass, borderColor: theme.glassEdge }]}>
      <TextInput accessibilityLabel="Información solicitada" multiline maxLength={5000} value={response} onChangeText={(text) => setDraft({ requestId: pending.id, text })}
        editable={!busy && !changed && !refreshing} placeholder="Escribe aquí la información" placeholderTextColor={theme.muted}
        style={[styles.input, { color: theme.ink }]} />
      </GlassSurface>
      <Action label={busy ? 'Enviando…' : 'Enviar información'} disabled={busy || changed || refreshing || !response.trim()} onPress={() => void submit()} />
    </>}
    {!!error && <><Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text>
      {(changed || !pending) && <Action label={refreshing ? 'Actualizando…' : changed ? 'Actualizar solicitud' : 'Reintentar'} disabled={refreshing} onPress={refresh} />}</>}
    {!!previousDraft && <><Text accessibilityRole="alert" style={{ color: theme.error }}>Tu respuesta anterior no se ha enviado:</Text>
      <Text selectable style={{ color: theme.ink }}>{previousDraft}</Text></>}
  </View>;
}

export function TechnicianWorkActions({ incidentId, onChanged, onAvailability }: Props & { onAvailability?: (available: boolean) => void }) {
  const theme = useTheme();
  const [assignment, setAssignment] = useState<TechnicianAssignment | null | undefined>();
  const [mode, setMode] = useState<'reject' | 'resolve' | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const request = new AbortController(); controller.current = request;
    getTechnicianAssignments(request.signal).then((items) => {
      if (!request.signal.aborted) {
        const current = items.find((item) => item.incidentId === incidentId) ?? null;
        setAssignment(current); onAvailability?.(!!current); setError('');
      }
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar las asignaciones.');
    });
    return () => { request.abort(); controller.current = null; };
  }, [incidentId, attempt, onAvailability]);

  async function run(action: 'accept' | 'reject' | 'start' | 'resolve') {
    if (!assignment || busy || !controller.current || ((action === 'reject' || action === 'resolve') && !text.trim())) return;
    setBusy(true); setError('');
    try {
      await performTechnicianAction(assignment.id, action, text.trim(), controller.current.signal);
      if (controller.current?.signal.aborted) return;
      setMode(null); setText(''); setAttempt((value) => value + 1); onChanged();
    } catch (cause) {
      if (controller.current?.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : 'No se pudo registrar la acción.');
      if (cause instanceof ApiError && cause.status === 409) { setAttempt((value) => value + 1); onChanged(); }
    } finally { if (controller.current && !controller.current.signal.aborted) setBusy(false); }
  }

  if (assignment === null && !error) return null;
  return <View style={styles.section}>
    {assignment === undefined && !error && <ActivityIndicator accessibilityLabel="Consultando trabajo asignado" color={theme.accent} />}
    {assignment && <>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.ink }]}>Trabajo asignado</Text>
      {!mode && assignment.status === 'PENDING' && <View style={styles.actions}>
        <Action label="Aceptar trabajo" disabled={busy} onPress={() => void run('accept')} />
        <Action label="Rechazar" disabled={busy} onPress={() => setMode('reject')} />
      </View>}
      {!mode && assignment.status === 'ACCEPTED' && <Action label="Iniciar intervención" disabled={busy} onPress={() => void run('start')} />}
      {!mode && assignment.status === 'IN_PROGRESS' && <Action label="Documentar y resolver" disabled={busy} onPress={() => setMode('resolve')} />}
      {mode && <>
        <Text style={{ color: theme.ink }}>{mode === 'reject' ? 'Motivo del rechazo' : 'Describe el trabajo realizado'}</Text>
        <GlassSurface variant="clear" style={[styles.inputGlass, { backgroundColor: theme.glass, borderColor: theme.glassEdge }]}>
        <TextInput accessibilityLabel={mode === 'reject' ? 'Motivo del rechazo' : 'Descripción de la intervención'}
          multiline maxLength={mode === 'reject' ? 2000 : 5000} value={text} onChangeText={setText} editable={!busy}
          style={[styles.input, { color: theme.ink }]} />
        </GlassSurface>
        <View style={styles.actions}>
          <Action label={busy ? 'Guardando…' : mode === 'reject' ? 'Confirmar rechazo' : 'Marcar como resuelta'} disabled={busy || !text.trim()} onPress={() => void run(mode)} />
          <Action label="Cancelar" disabled={busy} onPress={() => { setMode(null); setText(''); setError(''); }} />
        </View>
      </>}
    </>}
    {!!error && <><Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text>
      {!assignment && <Action label="Reintentar" onPress={() => { setError(''); setAttempt((value) => value + 1); }} />}</>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 10, paddingVertical: 12 }, heading: { fontSize: 15, fontWeight: '700' },
  inputGlass: { borderWidth: 1, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' },
  input: { minHeight: 76, padding: 10, textAlignVertical: 'top', backgroundColor: 'transparent' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
});
