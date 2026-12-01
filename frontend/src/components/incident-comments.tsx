import { GlassAction } from '@/components/glass-action';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';

import { GlassSurface } from '@/components/glass-surface';
import { useTheme } from '@/hooks/use-theme';
import { createIncidentComment, getIncidentComments, type IncidentComment } from '@/services/incident-comments';

export function IncidentComments({ incidentId, onCreated, showList = true, allowWrite = true }: { incidentId: string; onCreated?: () => void; showList?: boolean; allowWrite?: boolean }) {
  const theme = useTheme();
  const [comments, setComments] = useState<IncidentComment[] | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const inputRef = useRef<TextInput>(null);
  const [inputHeight, setInputHeight] = useState(80);

  const resizeWebInput = useCallback(() => {
    if (process.env.EXPO_OS !== 'web') return;
    const input = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.max(80, input.scrollHeight)}px`;
  }, []);

  useLayoutEffect(() => {
    resizeWebInput();
  }, [body, comments, allowWrite, resizeWebInput]);

  useEffect(() => {
    if (process.env.EXPO_OS !== 'web' || typeof ResizeObserver === 'undefined') return;
    const input = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!input) return;
    let width = 0;
    const observer = new ResizeObserver((entries) => {
      const nextWidth = entries[0]?.contentRect.width ?? 0;
      if (nextWidth !== width) { width = nextWidth; resizeWebInput(); }
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [comments, allowWrite, resizeWebInput]);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    getIncidentComments(incidentId, controller.signal).then((data) => {
      if (!controller.signal.aborted) setComments(data);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los comentarios.');
    });
    return () => { controller.abort(); request.current = null; };
  }, [incidentId, attempt]);

  async function send() {
    if (!body.trim() || inFlight.current || !request.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    const controller = request.current;
    try {
      const comment = await createIncidentComment(incidentId, body.trim(), controller.signal);
      if (!controller.signal.aborted) {
        setComments((current) => [...(current ?? []), comment]);
        setBody('');
        onCreated?.();
      }
    } catch (cause: unknown) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudo enviar el comentario.');
    } finally {
      inFlight.current = false;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return <View style={[styles.container, { borderColor: theme.line }]}>
    <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>Comentarios internos</Text>
    {comments === null && !error && <ActivityIndicator accessibilityLabel="Cargando comentarios" color={theme.accent} />}
    {showList && comments?.length === 0 && <Text style={{ color: theme.muted }}>Todavía no hay comentarios.</Text>}
    {showList && comments?.map((comment) => <View key={comment.id} style={styles.comment}>
      <Text style={[styles.author, { color: theme.ink }]}>{comment.authorName || 'Personal'} · {new Date(`${comment.createdAt}Z`).toLocaleString('es-ES')}</Text>
      <Text selectable style={{ color: theme.ink }}>{comment.body}</Text>
    </View>)}
    {!!error && <Text accessibilityRole="alert" style={{ color: theme.error }}>{error}</Text>}
    {comments === null && !!error && <GlassAction accessibilityRole="button" onPress={() => { setError(''); setAttempt((value) => value + 1); }}><Text style={{ color: theme.accent }}>Reintentar</Text></GlassAction>}
    {comments !== null && allowWrite && <>
      <GlassSurface variant="clear" style={[styles.inputGlass, { backgroundColor: theme.glass, borderColor: theme.glassEdge }]}>
        <TextInput ref={inputRef} nativeID="incident-comment-input" accessibilityLabel="Comentario interno" multiline maxLength={2000} value={body} onChangeText={setBody} editable={!saving}
          placeholder="Escribe un comentario para el personal" placeholderTextColor={theme.muted}
          onContentSizeChange={(event) => {
            if (process.env.EXPO_OS !== 'web') setInputHeight(Math.max(80, event.nativeEvent.contentSize.height));
          }}
          style={[styles.input, { color: theme.ink }, process.env.EXPO_OS !== 'web' && { height: inputHeight }]} />
      </GlassSurface>
      <GlassAction accessibilityRole="button" accessibilityState={{ disabled: saving || !body.trim(), busy: saving }}
        disabled={saving || !body.trim()} onPress={() => void send()} style={styles.button}>
        <Text style={{ color: theme.accent, opacity: saving || !body.trim() ? 0.5 : 1 }}>{saving ? 'Enviando…' : 'Enviar comentario'}</Text>
      </GlassAction>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  container: { minWidth: 0, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 12, gap: 12 },
  title: { fontSize: 15, fontWeight: '700' },
  comment: { gap: 4 },
  author: { fontSize: 12, fontWeight: '600' },
  inputGlass: { minWidth: 0, borderWidth: 1, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' },
  input: { minWidth: 0, width: '100%', minHeight: 80, padding: 10, textAlignVertical: 'top', backgroundColor: 'transparent' },
  button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
