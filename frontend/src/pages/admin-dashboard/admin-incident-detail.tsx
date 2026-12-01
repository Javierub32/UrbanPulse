import type { ImageSource } from 'expo-image';
import { useAuth } from '@/context/AuthContext';
import { IncidentAttachments, useIncidentAttachments } from '@/pages/incident-detail/components/incident-attachments';
import { GlassAction } from '@/components/glass-action';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { Armchair, ArrowDown, ArrowLeft, Brush, CalendarDays, Check, ChevronDown, CircleAlert, CircleCheck, Flag, Lightbulb, MapPin, Minus, Pencil, Route, Shapes, TrafficCone, Trash2, Trees, TriangleAlert, UserRound, X } from 'lucide-react-native';
import { memo, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassSurface } from '@/components/glass-surface';
import { TicketPhoto } from '@/components/incident-ticket';
import { useTheme } from '@/hooks/use-theme';
import { IncidentActivityTimeline } from '@/components/incident-activity-timeline';
import { TICKET_BOTTOM_RISE_DURATION, TICKET_OVERSHOOT, TICKET_SETTLE_DURATION, TicketDetail } from '@/pages/incidents/components/ticket-stack';
import { parseDate } from '@/pages/incidents/incident-filters';
import LocationMap from '@/pages/report/components/location-map';
import { categories } from '@/pages/report/services/report-service';
import type { IncidentAssignment, IncidentDetail } from '@/types/incidents';

import { detailSidebarInset } from './admin-shell';
import { GlassFilterMenu, type GlassFilterOption } from './glass-filter-menu';
import { IncidentComments } from '@/components/incident-comments';
import { changedReviewFields, coordinates, draftFrom, updateReviewDraft, type ReviewDraft } from './incident-review-draft';
import { commitIncidentDraft } from './commit-incident-draft';
import { finalizationDate } from './incident-finalization';
import { incidentStatus } from './incident-status';
import { Reveal, Skeleton } from './motion';
import { OperatorExitGuardContext } from './operator-exit-guard';
import { getAssignmentCatalog, type AssignmentCatalogOption, type AssignmentDestination, type ReviewCommand } from './review-service';
import { StatusPill } from './status-pill';
import { useAdminTheme } from './theme';
import { useIncidentReview } from './use-incident-review';

const CONTENT_MAX_WIDTH = 1460;
const MODULE_GAP = 20;
const HISTORY_WIDTH = 272;
const LOCATION_WIDTH = 234;
const MODULE_ENTER_DURATION = 880;

const priorities = [
  { value: 'LOW', label: 'Baja', icon: ArrowDown, tone: 'success' },
  { value: 'MEDIUM', label: 'Media', icon: Minus, tone: 'accent' },
  { value: 'HIGH', label: 'Alta', icon: TriangleAlert, tone: 'warning' },
  { value: 'CRITICAL', label: 'Crítica', icon: CircleAlert, tone: 'danger' },
] as const;
const categoryIcons = {
  PUBLIC_ROAD: Route,
  STREET_LIGHTING: Lightbulb,
  TRAFFIC: TrafficCone,
  GREEN_AREAS: Trees,
  CLEANING: Brush,
  WASTE: Trash2,
  STREET_FURNITURE: Armchair,
  OTHER: Shapes,
};
const categoryOptions = categories.map((option) => ({ ...option, icon: categoryIcons[option.value] }));

type ReasonAction = 'reject' | 'request-information' | 'cancel-information';
type ReasonEditor = { reason: string; error?: string } & (
  { action: ReasonAction } | { action: 'withdraw'; assignmentId: string }
);
type LocationAnchor = { x: number; y: number; width: number; height: number };
type AssignmentDraft = { departmentId: string; teamId?: string; technicianId?: string };

const formatDate = (value: string | null) => parseDate(value)?.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) ?? 'No disponible';

export default function AdminIncidentDetailScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const incidentId = typeof id === 'string' && id ? id : undefined;
  return <AdminIncidentDetail key={incidentId ?? 'missing'} id={incidentId} fromMap={from === 'map'} />;
}

function AdminIncidentDetail({ id, fromMap }: { id?: string; fromMap: boolean }) {
  const theme = useAdminTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const workspaceExitGuardRef = use(OperatorExitGuardContext);
  const { width, height } = useWindowDimensions();
  const review = useIncidentReview(id);
  const { session } = useAuth();
  const { incident, busy, locked, loading, readError, notice, actionError } = review;
  const attachments = useIncidentAttachments(incident?.id, session?.accessToken);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<ReviewDraft> | null>(null);
  const [assignmentDraft, setAssignmentDraft] = useState<AssignmentDraft | null>(null);
  const [assignmentFormVersion, setAssignmentFormVersion] = useState(0);
  const [draftError, setDraftError] = useState('');
  const [manualLocation, setManualLocation] = useState(false);
  const [locationAnchor, setLocationAnchor] = useState<LocationAnchor | null>(null);
  const [reasonEditor, setReasonEditor] = useState<ReasonEditor | null>(null);
  const [activityRevision, setActivityRevision] = useState(0);
  const [operatorReason, setOperatorReason] = useState('');
  const [reopening, setReopening] = useState(false);
  const [openMenu, setOpenMenu] = useState<'category' | 'priority' | null>(null);
  const [leaveRequest, setLeaveRequest] = useState<(() => void) | null>(null);
  const [approvedExit, setApprovedExit] = useState<(() => void) | null>(null);
  const saveInFlight = useRef(false);
  const locationCard = useRef<View>(null);
  const assignmentCard = useRef<View>(null);
  const historyCard = useRef<View>(null);
  const [assignmentMinHeight, setAssignmentMinHeight] = useState(0);
  const [historyMinHeight, setHistoryMinHeight] = useState(0);
  const saved = incident ? draftFrom(incident) : null;
  const values = saved ? { ...saved, ...draft } : null;
  const fieldChanges = saved && values ? changedReviewFields(saved, values) : [];
  const changedFields = [...fieldChanges, ...(assignmentDraft ? ['Asignación'] : [])];
  const hasChanges = incident ? changedFields.length > 0 : draft !== null || assignmentDraft !== null;
  const padding = width < 660 ? 14 : width < 1100 ? 24 : 34;
  const sidebarInset = detailSidebarInset(width);
  const supportsZoom = process.env.EXPO_OS === 'web' && typeof CSS !== 'undefined' && CSS.supports('zoom', '1');
  const detailZoom = supportsZoom ? width >= 2350 ? 1.3 : width >= 2100 ? 1.2 : width >= 1900 ? 1.12 : 1 : 1;
  const contentWidth = Math.min(CONTENT_MAX_WIDTH, (width - sidebarInset) / detailZoom) - padding * 2;
  const historyAside = contentWidth >= 1000;
  const mainWidth = contentWidth - (historyAside ? HISTORY_WIDTH + MODULE_GAP : 0);
  const locationAside = mainWidth >= 680;
  const overviewWidth = mainWidth - (locationAside ? LOCATION_WIDTH + MODULE_GAP : 0);
  const descriptionAside = overviewWidth >= 420;
  const ticketAside = mainWidth >= 618;
  const showFields = editing && !reasonEditor;
  const canEdit = showFields && !locked;
  const draftLatitude = values?.latitude ?? '';
  const draftLongitude = values?.longitude ?? '';
  const savedLatitude = incident?.latitude;
  const savedLongitude = incident?.longitude;
  const draftPoint = useMemo(() => coordinates(draftLatitude, draftLongitude), [draftLatitude, draftLongitude]);
  const savedPoint = useMemo(() => savedLatitude != null && savedLongitude != null
    ? { latitude: savedLatitude, longitude: savedLongitude }
    : null, [savedLatitude, savedLongitude]);
  const point = draftPoint ?? savedPoint;
  const saving = busy === 'edit' || busy === 'assign' || busy === 'reassign';
  const pendingError = draftError || actionError
    || (notice?.conflict ? notice.text : '');

  const measureTallCards = useCallback(() => {
    if (detailZoom === 1) return;
    const measure = (ref: React.RefObject<View | null>, setHeight: (value: number) => void) => {
      ref.current?.measureInWindow((_x, y) => {
        if (y >= 0 && y < height - 60) setHeight(Math.max(0, Math.round((height - y - 28) / detailZoom)));
      });
    };
    measure(assignmentCard, setAssignmentMinHeight);
    measure(historyCard, setHistoryMinHeight);
  }, [detailZoom, height]);

  useEffect(() => {
    if (detailZoom === 1) return;
    const frame = requestAnimationFrame(measureTallCards);
    return () => cancelAnimationFrame(frame);
  }, [detailZoom, width, height, incident?.id, measureTallCards]);

  const blockExit = useCallback((leave: () => void) => {
    if (!hasChanges) return false;
    Keyboard.dismiss();
    setOpenMenu(null);
    setLeaveRequest((current) => current ?? leave);
    return true;
  }, [hasChanges]);

  usePreventRemove(hasChanges, ({ data }) => {
    blockExit(() => navigation.dispatch(data.action));
  });

  useFocusEffect(useCallback(() => {
    if (!hasChanges) return;
    if (workspaceExitGuardRef) workspaceExitGuardRef.current = blockExit;
    const hardwareBack = process.env.EXPO_OS === 'android'
      ? BackHandler.addEventListener('hardwareBackPress', () => !router.canGoBack() && blockExit(BackHandler.exitApp))
      : undefined;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    if (process.env.EXPO_OS === 'web') window.addEventListener('beforeunload', beforeUnload);
    return () => {
      if (workspaceExitGuardRef?.current === blockExit) workspaceExitGuardRef.current = null;
      hardwareBack?.remove();
      if (process.env.EXPO_OS === 'web') window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [blockExit, hasChanges, router, workspaceExitGuardRef]));

  useEffect(() => {
    approvedExit?.();
  }, [approvedExit]);

  function back() {
    function leave() {
      if (router.canGoBack()) router.back();
      else router.replace(fromMap ? '/operator/map' : '/operator/incidents');
    }
    if (!blockExit(leave)) leave();
  }

  function patchDraft(patch: Partial<ReviewDraft>) {
    if (!saved || !canEdit) return;
    review.clearFeedback();
    setDraftError('');
    setDraft((current) => updateReviewDraft(saved, current, patch));
  }

  function discardDraft() {
    if (saveInFlight.current) return;
    setDraft(null);
    setAssignmentDraft(null);
    setAssignmentFormVersion((current) => current + 1);
    setEditing(false);
    setDraftError('');
    setManualLocation(false);
    setLocationAnchor(null);
    setOpenMenu(null);
    review.clearFeedback();
  }

  function openLocationEditor() {
    if (locked || reasonEditor) return;
    Keyboard.dismiss();
    review.clearFeedback();
    setEditing(true);
    setOpenMenu(null);
    locationCard.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) setLocationAnchor({ x, y, width, height });
    });
  }

  async function submit(command: ReviewCommand) {
    if (await review.submit(command)) {
      setReasonEditor(null);
      setReopening(false);
      setOperatorReason('');
      return true;
    }
    return false;
  }

  function leaveAfterDiscard() {
    if (!leaveRequest || saveInFlight.current) return;
    discardDraft();
    setApprovedExit(() => leaveRequest);
    setLeaveRequest(null);
  }

  async function saveFields(leave?: () => void) {
    if (!values || !hasChanges || !canEdit || saveInFlight.current) return;
    if (assignmentDraft && !assignmentDraft.teamId && !assignmentDraft.technicianId) {
      setDraftError('Selecciona un equipo o técnico para completar la asignación.');
    } else if (fieldChanges.length > 0 && !values.category) {
      setDraftError('Selecciona una categoría para guardar.');
    } else if (fieldChanges.length > 0 && !values.priority) {
      setDraftError('Selecciona una prioridad para guardar.');
    } else if (fieldChanges.length > 0 && !draftPoint) {
      setManualLocation(true);
      setDraftError('Introduce una latitud entre −90 y 90 y una longitud entre −180 y 180.');
    } else {
      setDraftError('');
      setOpenMenu(null);
      saveInFlight.current = true;
      try {
        const body: AssignmentDestination | null = assignmentDraft?.teamId
          ? { departmentId: assignmentDraft.departmentId, teamId: assignmentDraft.teamId }
          : assignmentDraft?.technicianId ? { departmentId: assignmentDraft.departmentId, technicianId: assignmentDraft.technicianId } : null;
        let fieldsWereSaved = false;
        const committed = await commitIncidentDraft({
          saveFields: fieldChanges.length > 0 && draftPoint
            ? () => review.submit({ action: 'edit', body: { category: values.category, priority: values.priority, ...draftPoint } })
            : undefined,
          saveAssignment: body ? () => review.submit({ action: review.workActive ? 'reassign' : 'assign', body }) : undefined,
          fieldsSaved: () => { fieldsWereSaved = true; setDraft(null); setManualLocation(false); },
        });
        if (!committed) {
          if (fieldsWereSaved && body) setDraftError('Los datos de la incidencia se han guardado, pero la asignación sigue pendiente.');
          return;
        }
        if (assignmentDraft) {
          setAssignmentDraft(null);
          setAssignmentFormVersion((current) => current + 1);
        }
        setEditing(false);
        setLeaveRequest(null);
        if (leave) setApprovedExit(() => leave);
      } finally {
        saveInFlight.current = false;
      }
    }
  }

  function openReason(action: ReasonAction) {
    if (locked || hasChanges) return;
    review.clearFeedback();
    setEditing(false);
    setManualLocation(false);
    setReasonEditor({ action, reason: '' });
  }

  function openWithdrawal(assignmentId: string) {
    if (locked || hasChanges || !review.workActive) return;
    review.clearFeedback();
    setEditing(false);
    setManualLocation(false);
    setOpenMenu(null);
    setReasonEditor({ action: 'withdraw', assignmentId, reason: '' });
  }

  function sendReason() {
    if (!reasonEditor) return;
    const reason = reasonEditor.reason.trim();
    if (!reason) {
      setReasonEditor({ ...reasonEditor, error: 'Escribe un motivo.' });
      return;
    }
    if (reasonEditor.action === 'withdraw') {
      void submit({ action: 'withdraw', body: { assignmentId: reasonEditor.assignmentId, reason } });
    } else if (reasonEditor.action === 'cancel-information') {
      if (review.pendingInformation) void submit({ action: 'cancel-information', body: { requestId: review.pendingInformation.id, reason } });
    } else {
      void submit({ action: reasonEditor.action, body: { reason } });
    }
  }

  const exitDialog = leaveRequest && (
    <LeaveChangesDialog
      saving={saving}
      canSave={canEdit && hasChanges}
      error={pendingError}
      onSave={() => void saveFields(leaveRequest)}
      onDiscard={leaveAfterDiscard}
      onStay={() => { if (!saveInFlight.current) setLeaveRequest(null); }}
    />
  );

  const dialogs = <>
    {exitDialog}
    {locationAnchor && values && <LocationEditor
      anchor={locationAnchor}
      point={point}
      values={values}
      disabled={!canEdit}
      onChange={patchDraft}
      onClose={() => setLocationAnchor(null)}
    />}
  </>;

  if (!incident) {
    return (
      <DetailScroll padding={padding} sidebarInset={sidebarInset} dialog={dialogs}>
        <DetailHeading title="Incidencia" backLabel={fromMap ? 'Volver al mapa' : 'Volver a Incidencias'} onBack={back} />
        {loading && (
          <View accessibilityRole="progressbar" accessibilityLabel="Cargando incidencia" style={styles.moduleGroup}>
            <Skeleton style={styles.shortSkeleton} />
            <Skeleton style={styles.detailSkeleton} />
          </View>
        )}
        {readError && <ReadFailure message={readError.message} retryable={readError.retryable} retry={review.refresh} />}
      </DetailScroll>
    );
  }

  const category = values?.category ?? incident.category;
  const priority = values?.priority ?? incident.priority ?? '';
  const priorityLabel = priority || 'Sin definir';
  const categoryLabel = categories.find((item) => item.value === category)?.label ?? (category || 'Sin categoría');
  const finalized = incident.status === 'RESOLVED' || incident.status === 'CLOSED';
  const resolvedAt = finalizationDate(incident.status, incident.history);
  const priorityOptions = priorities.map(({ tone, ...option }) => ({ ...option, color: theme[tone] }));

  const assignment = incident.history.findLast((entry) => entry.assignment)?.assignment;
  function reasonForm(editor: ReasonEditor) {
    const withdrawal = editor.action === 'withdraw';
    const targetChanged = withdrawal && (!review.workActive || editor.assignmentId !== assignment?.id);
    const label = withdrawal ? 'Motivo de la retirada'
      : editor.action === 'reject' ? 'Motivo del descarte' : editor.action === 'cancel-information' ? 'Motivo de la cancelación' : 'Información que necesitas';
    const confirmation = withdrawal ? 'Confirmar retirada'
      : editor.action === 'reject' ? 'Descartar incidencia' : editor.action === 'cancel-information' ? 'Confirmar cancelación' : 'Registrar solicitud';

    return <View style={styles.editor}>
      <Text style={[styles.fieldLabel, { color: theme.text }]}>{label}</Text>
      <GlassSurface variant="clear" style={[styles.reasonInputGlass, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
        <TextInput accessibilityLabel={label} editable={!locked && !targetChanged} maxLength={2000}
          multiline value={editor.reason} onChangeText={(reason) => setReasonEditor({ ...editor, reason, error: undefined })}
          style={[styles.input, styles.reasonInput, { color: theme.text }]} />
      </GlassSurface>
      <InlineError message={targetChanged ? 'La asignación ha cambiado. Cancela y revisa el destino actual.' : editor.error || actionError} />
      <View style={styles.buttonRow}>
        <ActionButton id={`admin-review-confirm-${editor.action}`} label={confirmation}
          tone={withdrawal || editor.action === 'reject' || editor.action === 'cancel-information' ? 'danger' : 'primary'}
          disabled={locked || targetChanged} busy={busy === editor.action} onPress={sendReason} />
        <ActionButton label="Cancelar" disabled={locked} onPress={() => { setReasonEditor(null); review.clearFeedback(); }} />
      </View>
    </View>;
  }

  const ticketAndAssignments = (
    <View style={[styles.moduleGroup, ticketAside && styles.across]}>
      <View style={[styles.ticketColumn, ticketAside && styles.ticketColumnAside]}>
        <PinnedTicket incident={incident} retry={review.refresh} cover={attachments.cover} />
      </View>
      <Reveal from="bottom" index={3} distance={66} duration={MODULE_ENTER_DURATION} style={ticketAside && styles.grow}>
        <View ref={assignmentCard} collapsable={false} onLayout={measureTallCards}>
        <DetailCard id="admin-card-assignments" title="Asignaciones" icon={<UserRound size={17} color={theme.muted} aria-hidden />} style={detailZoom > 1 ? { minHeight: assignmentMinHeight } : undefined}>
          {review.assignable || review.workActive ? (
            <AssignmentForm
              key={`${incident.id}-${incident.status}-${assignmentFormVersion}`}
              assignment={review.workActive ? assignment ?? undefined : undefined}
              draft={assignmentDraft}
              locked={locked || !!reasonEditor || reopening}
              busy={busy === 'assign' || busy === 'reassign'}
              error={actionError}
              clearFeedback={review.clearFeedback}
              onEdit={() => { review.clearFeedback(); setEditing(true); }}
              onDraftChange={(value) => { setDraftError(''); setAssignmentDraft(value); }}
            />
          ) : assignment ? (
            <>
              {assignment.department && <AssignmentValue label="Departamento" value={assignment.department} />}
              {assignment.team && <AssignmentValue label="Equipo" value={assignment.team} />}
              {assignment.technicianId && <AssignmentPerson name={assignment.technicianName || assignment.technicianId} />}
            </>
          ) : (
            <Text style={[styles.secondary, { color: theme.muted }]}>Sin asignaciones registradas.</Text>
          )}
          {review.workActive && assignment?.id && !reasonEditor && (
            <ActionButton id="admin-withdraw-assignment" label="Retirar asignación" tone="danger" subtle
              disabled={locked || hasChanges || editing || reopening} onPress={() => openWithdrawal(assignment.id)} />
          )}
          {reasonEditor?.action === 'withdraw' && reasonForm(reasonEditor)}
        </DetailCard>
        </View>
      </Reveal>
    </View>
  );

  return (
    <DetailScroll padding={padding} sidebarInset={sidebarInset} dialog={dialogs}>
      <DetailHeading
        title={incident.title?.trim() || 'Incidencia sin título'}
        status={incident.status}
        backLabel={fromMap ? 'Volver al mapa' : 'Volver a Incidencias'}
        onBack={back}
        editable={false}
        editing={editing}
        editDisabled={locked}
        onEdit={() => { review.clearFeedback(); setEditing(true); }}
        pendingKey={hasChanges ? 'changed' : 'unchanged'}
        pending={editing ? (onMeasure, compact, layoutKey) => (
          <PendingChanges
            key={layoutKey}
            fields={changedFields}
            saving={saving}
            canSave={canEdit && hasChanges}
            onSave={() => void saveFields()}
            onDiscard={discardDraft}
            onMeasure={onMeasure}
            compact={compact}
          />
        ) : undefined}
      />
      {editing && !!pendingError && <InlineError message={pendingError} />}
      {readError && <ReadFailure message={readError.message} retryable={readError.retryable} retry={review.refresh} />}

      <View style={[styles.moduleGroup, historyAside && styles.across]}>
        <View style={[styles.moduleGroup, historyAside && styles.grow]}>
          <View style={[styles.moduleGroup, styles.overviewLayer, locationAside && styles.alignedColumns]}>
            <View style={[styles.moduleGroup, locationAside && styles.grow, descriptionAside && styles.alignedColumns, openMenu === 'category' && styles.menuLayer]}>
              <View style={[styles.evidenceColumn, styles.fieldLayer, descriptionAside && styles.evidenceAside]}>
                <Reveal from="left" distance={88} duration={MODULE_ENTER_DURATION}>
                  <GlassSurface nativeID="admin-card-evidence" style={[styles.imageFrame, { backgroundColor: theme.detailGlass, borderColor: theme.detailGlassBorder }]}>
                    <TicketPhoto key={attachments.cover?.uri ?? incident.imageUri ?? 'no-photo'} uri={incident.imageUri} source={attachments.cover} fitToImage style={styles.imageContent} />
                  </GlassSurface>
                </Reveal>

                <Reveal from="top" index={1} distance={62} duration={MODULE_ENTER_DURATION} style={[styles.fieldLayer, descriptionAside && styles.expand]}>
                  <DetailCard id="admin-card-information" title="Detalles" style={[styles.compactCard, descriptionAside && styles.expand]}>
                    {(
                      <View style={[styles.editorLabel, openMenu === 'category' && styles.menuLayer]}>
                        <Text style={[styles.secondary, { color: theme.muted }]}>Categoría</Text>
                        <GlassFilterMenu
                          id="review-category"
                          label="Categoría"
                          value={category ?? ''}
                          options={categoryOptions}
                          emptyLabel={categoryLabel}
                          field={{ open: openMenu === 'category', onOpenChange: (open) => { if (open) { review.clearFeedback(); setEditing(true); } setOpenMenu(open ? 'category' : null); } }}
                          disabled={locked || !!reasonEditor}
                          onChange={(value) => patchDraft({ category: value })}
                        />
                      </View>
                    )}
                    <View style={styles.dateFields}>
                      <DetailDate label="Registrada" value={incident.registeredAt} />
                      <DetailDate label="Actualizada" value={incident.updatedAt} />
                    </View>
                    {finalized && <View style={[styles.finalizedSection, { borderTopColor: theme.border }]}>
                      <DetailDate label="Finalizada" value={resolvedAt} finalized />
                    </View>}
                  </DetailCard>
                </Reveal>
              </View>

              <Reveal from="left" index={2} distance={78} duration={MODULE_ENTER_DURATION} style={descriptionAside && styles.grow}>
                <DetailCard id="admin-card-description" title="Descripción" style={descriptionAside && styles.expand}>
                  <Text selectable style={[styles.overviewDescription, { color: theme.text }]}>{incident.description?.trim() || 'Sin descripción.'}</Text>
                </DetailCard>
              </Reveal>
            </View>

            <View style={[styles.moduleGroup, locationAside && styles.locationAside, openMenu === 'priority' && styles.menuLayer]}>
              <Reveal from="top" index={1} distance={68} duration={MODULE_ENTER_DURATION} style={locationAside && styles.expand}>
                <View ref={locationCard} collapsable={false} style={locationAside && styles.expand}>
                <DetailCard id="admin-card-location" title="Ubicación" icon={<MapPin size={17} color={theme.muted} aria-hidden />} style={locationAside ? styles.expand : undefined}>
                  <View nativeID="admin-detail-location-map" style={[styles.mapFrame, { backgroundColor: theme.track }, locationAside && styles.expand]}>
                    <View style={StyleSheet.absoluteFill}>
                      <LocationMap
                        coordinate={point}
                        height="100%"
                        showAttribution={false}
                      />
                    </View>
                  </View>
                  <GlassAction nativeID="admin-edit-location" accessibilityRole="button" accessibilityLabel="Editar ubicación" accessibilityState={{ disabled: locked || !!reasonEditor }} disabled={locked || !!reasonEditor} onPress={openLocationEditor} style={styles.inlineEdit}>
                    <Text style={[styles.fieldLabel, { color: theme.accent }]}>Editar ubicación</Text><ChevronDown size={17} color={theme.accent} aria-hidden />
                  </GlassAction>
                  {showFields && manualLocation && values && (
                    <CoordinateEditor values={values} disabled={locked} onChange={patchDraft} />
                  )}
                </DetailCard>
                </View>
              </Reveal>

              <Reveal from="bottom" index={2} distance={64} duration={MODULE_ENTER_DURATION} style={styles.fieldLayer}>
                <DetailCard id="admin-card-priority" title="Prioridad" icon={<Flag size={17} color={theme.muted} aria-hidden />}>
                  {(
                    <GlassFilterMenu
                      id="review-priority"
                      label="Prioridad"
                      value={priority}
                      options={priorityOptions}
                      emptyLabel={priorityLabel}
                      field={{ open: openMenu === 'priority', onOpenChange: (open) => { if (open) { review.clearFeedback(); setEditing(true); } setOpenMenu(open ? 'priority' : null); } }}
                      disabled={locked || !!reasonEditor}
                      onChange={(value) => patchDraft({ priority: value })}
                    />
                  )}
                </DetailCard>
              </Reveal>
            </View>
          </View>

          {historyAside && ticketAndAssignments}
        </View>

        <Reveal from="right" index={1} distance={102} duration={MODULE_ENTER_DURATION} style={historyAside && styles.historyAside}>
          <View ref={historyCard} collapsable={false} onLayout={measureTallCards}>
          {session?.accessToken && attachments.gallery && <DetailCard id="admin-card-attachments" title="Archivos adjuntos">
            <IncidentAttachments key={`${incident.id}:${session.accessToken}`}
              incidentId={incident.id} token={session.accessToken} state={attachments.gallery} retry={attachments.retry} />
          </DetailCard>}
          <DetailCard id="admin-card-history" title="Historial" style={detailZoom > 1 && historyAside ? { minHeight: historyMinHeight } : undefined}>
            <IncidentActivityTimeline incidentId={incident.id} revision={`${incident.updatedAt ?? ''}:${activityRevision}`} />
            {review.verifiable && <View style={[styles.reviewSection, { borderTopColor: theme.border }]}>
              {!reopening ? <View style={styles.editor}>
                <ActionButton label="Verificar y cerrar" tone="primary" disabled={locked || editing || hasChanges} busy={busy === 'close'} onPress={() => void submit({ action: 'close' })} />
                <ActionButton label="Reabrir incidencia" disabled={locked || editing || hasChanges} onPress={() => { review.clearFeedback(); setReopening(true); }} />
              </View> : <View style={styles.editor}>
                <Text style={[styles.fieldLabel, { color: theme.text }]}>Motivo de la reapertura</Text>
                <GlassSurface variant="clear" style={[styles.reasonInputGlass, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
                  <TextInput accessibilityLabel="Motivo de la reapertura" multiline maxLength={2000} value={operatorReason} onChangeText={setOperatorReason} editable={!locked}
                    style={[styles.input, styles.reasonInput, { color: theme.text }]} />
                </GlassSurface>
                <ActionButton label="Confirmar reapertura" disabled={locked || !operatorReason.trim()} busy={busy === 'reopen'}
                  onPress={() => void submit({ action: 'reopen', body: { reason: operatorReason.trim() } })} />
                <ActionButton label="Cancelar" disabled={locked} onPress={() => { setReopening(false); setOperatorReason(''); review.clearFeedback(); }} />
              </View>}
              <InlineError message={actionError} />
            </View>}
            {(review.reviewable || notice) && (
              <View style={[styles.reviewSection, { borderTopColor: theme.border }]}>
                {review.reviewable && !reasonEditor && (
                  <GlassSurface variant="clear" style={[styles.reviewActionsGlass, { backgroundColor: theme.detailGlass, borderColor: theme.detailGlassBorder }]}>
                    {review.pendingInformation && <View style={styles.editor}>
                      <Text style={[styles.fieldLabel, { color: theme.text }]}>Información pendiente de respuesta</Text>
                      <Text selectable style={{ color: theme.text }}>{review.pendingInformation.reason}</Text>
                      <Text style={[styles.secondary, { color: theme.text }]}>Espera la respuesta o cancela la solicitud para continuar la revisión.</Text>
                      <ActionButton label="Cancelar solicitud" glass subtle disabled={locked || hasChanges || editing} onPress={() => openReason('cancel-information')} />
                    </View>}
                    <View style={styles.buttonRow}>
                      <ActionButton id="admin-review-validate" label="Validar" glass subtle tone="primary" disabled={locked || hasChanges || editing || !!review.pendingInformation} busy={busy === 'validate'} onPress={() => void submit({ action: 'validate' })} />
                      <ActionButton id="admin-review-reject" label="Descartar" glass subtle tone="danger" disabled={locked || hasChanges || editing || !!review.pendingInformation} onPress={() => openReason('reject')} />
                    </View>
                    <ActionButton id="admin-review-request-information" label="Solicitar información" glass subtle disabled={locked || hasChanges || editing || !!review.pendingInformation} onPress={() => openReason('request-information')} />
                  </GlassSurface>
                )}
                {review.reviewable && reasonEditor && reasonEditor.action !== 'withdraw' && reasonForm(reasonEditor)}
                {!reasonEditor && !hasChanges && !review.assignable && <InlineError message={actionError} />}
                {notice && (!hasChanges || !notice.conflict) && <Text accessibilityLiveRegion="polite" style={[styles.secondary, { color: notice.conflict ? theme.warning : theme.success }]}>{notice.text}</Text>}
                {loading && <ActivityIndicator accessibilityLabel="Actualizando incidencia" color={theme.accent} />}
              </View>
            )}
            <View style={[styles.reviewSection, { borderTopColor: theme.border }]}>
              <IncidentComments incidentId={incident.id} showList={false} allowWrite={incident.status !== 'CLOSED' && incident.status !== 'REJECTED'} onCreated={() => setActivityRevision((value) => value + 1)} />
            </View>
          </DetailCard>
          </View>
        </Reveal>
      </View>

      {!historyAside && ticketAndAssignments}
    </DetailScroll>
  );
}

function AssignmentForm({ assignment, draft, locked, busy, error, clearFeedback, onEdit, onDraftChange }: {
  assignment?: IncidentAssignment;
  draft: AssignmentDraft | null;
  locked: boolean;
  busy: boolean;
  error: string;
  clearFeedback: () => void;
  onEdit: () => void;
  onDraftChange: (destination: AssignmentDraft | null) => void;
}) {
  const theme = useAdminTheme();
  const [chosenDepartment, setChosenDepartment] = useState<string | null>(null);
  const [chosenRecipient, setChosenRecipient] = useState<string | null>(null);
  const [menu, setMenu] = useState<'department' | 'recipient' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; options: AssignmentCatalogOption[]; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    getAssignmentCatalog(controller.signal).then((options) => {
      if (!controller.signal.aborted) setResult({ attempt, options });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        const error = cause instanceof Error ? cause.message : 'No se pudo cargar el catálogo de asignaciones.';
        setResult({ attempt, options: [], error });
      }
    });
    return () => controller.abort();
  }, [attempt]);

  if (result?.attempt !== attempt) {
    return <ActivityIndicator accessibilityLabel="Cargando destinos de asignación" color={theme.accent} />;
  }
  if (result.error) {
    return (
      <View style={styles.editor}>
        <InlineError message={result.error} />
        <ActionButton label="Reintentar" onPress={() => setAttempt((current) => current + 1)} />
      </View>
    );
  }

  const departments = result.options
    .filter((option) => option.kind === 'DEPARTMENT')
    .map(({ id, name }) => ({ value: id, label: name ?? id }));
  const initialDepartment = departments.find((option) => option.label === assignment?.department)?.value ?? '';
  const departmentId = chosenDepartment ?? draft?.departmentId ?? initialDepartment;
  const recipients = result.options.filter((option) => option.departmentId === departmentId);
  const initialRecipient = recipients.find((option) => option.kind === 'TECHNICIAN' && option.id === assignment?.technicianId)
    ?? recipients.find((option) => option.kind === 'TEAM' && option.name === assignment?.team);
  const recipientId = chosenRecipient ?? draft?.teamId ?? draft?.technicianId ?? initialRecipient?.id ?? '';
  const recipientOptions: GlassFilterOption[] = recipients.map(({ id, name, kind, assignedCount }) => ({
    value: id,
    label: (kind === 'TEAM' ? 'Equipo · ' : 'Técnico · ') + (name?.trim() || id),
    badge: {
      text: String(assignedCount),
      accessibilityLabel: assignedCount === 1 ? '1 incidencia activa' : assignedCount + ' incidencias activas',
    },
  }));
  function selectRecipient(id: string) {
    const recipient = recipients.find((option) => option.id === id);
    if (!recipient) return;
    clearFeedback();
    setChosenRecipient(id);
    if (departmentId === initialDepartment && id === initialRecipient?.id) {
      onDraftChange(null);
      return;
    }
    const destination: AssignmentDraft | null = recipient.kind === 'TEAM' ? { departmentId, teamId: recipient.id }
      : recipient.kind === 'TECHNICIAN' ? { departmentId, technicianId: recipient.id } : null;
    if (destination) onDraftChange(destination);
  }

  if (!departments.length) {
    return <Text style={[styles.secondary, { color: theme.muted }]}>No hay departamentos disponibles.</Text>;
  }

  return (
    <View style={styles.editor}>
      <Text style={[styles.secondary, { color: theme.muted }]}>Departamento</Text>
      <GlassFilterMenu
        id="assignment-department"
        label="Departamento"
        value={departmentId}
        options={departments}
        emptyLabel={assignment?.department || 'Selecciona un departamento'}
        field={{ open: menu === 'department', onOpenChange: (open) => { if (open) onEdit(); setMenu(open ? 'department' : null); }, inline: true }}
        disabled={locked}
        onChange={(value) => {
          if (value === departmentId) return;
          clearFeedback();
          setChosenDepartment(value);
          setChosenRecipient('');
          onDraftChange({ departmentId: value });
        }}
      />
      {!!departmentId && (recipientOptions.length ? <>
        <Text style={[styles.secondary, { color: theme.muted }]}>Equipo o técnico</Text>
        <GlassFilterMenu
          id="assignment-recipient"
          label="Equipo o técnico"
          value={recipientId}
          options={recipientOptions}
          emptyLabel={departmentId === initialDepartment ? assignment?.team || assignment?.technicianName || 'Selecciona un equipo o técnico' : 'Selecciona un equipo o técnico'}
          field={{ open: menu === 'recipient', onOpenChange: (open) => { if (open) onEdit(); setMenu(open ? 'recipient' : null); }, inline: true }}
          disabled={locked}
          onChange={selectRecipient}
        />
      </> : (
        <Text style={[styles.secondary, { color: theme.muted }]}>Este departamento no tiene equipos ni técnicos disponibles.</Text>
      ))}
      {assignment?.technicianId && <AssignmentPerson name={assignment.technicianName || assignment.technicianId} label={draft ? 'Personal actual' : undefined} />}
      <InlineError message={error} />
      {busy && <ActivityIndicator accessibilityLabel="Guardando asignación" color={theme.accent} />}
    </View>
  );
}


function DetailScroll({ padding, sidebarInset, children, dialog }: {
  padding: number;
  sidebarInset: number;
  children: ReactNode;
  dialog?: ReactNode;
}) {
  return (
    <KeyboardAvoidingView style={[styles.screen, { marginLeft: sidebarInset }]} behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        nativeID="admin-detail-canvas"
        style={styles.scroll}
        contentContainerStyle={styles.detailScrollContent}
        keyboardShouldPersistTaps="handled">
        <View nativeID="admin-detail-content" style={[styles.content, { paddingHorizontal: padding, paddingTop: padding }]}>{children}</View>
      </ScrollView>
      {dialog}
    </KeyboardAvoidingView>
  );
}

function LocationEditor({ anchor, point, values, disabled, onChange, onClose }: {
  anchor: LocationAnchor;
  point: ReturnType<typeof coordinates>;
  values: ReviewDraft;
  disabled: boolean;
  onChange: (patch: Partial<ReviewDraft>) => void;
  onClose: () => void;
}) {
  const theme = useAdminTheme();
  const [locationValues, setLocationValues] = useState(() => ({ ...values }));
  const [locationError, setLocationError] = useState('');
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const panelWidth = Math.max(1, Math.min(920, width - 32, Math.max(410, width * 0.62)));
  const panelHeight = Math.max(1, Math.min(760, height - 32, Math.max(520, height * 0.78)));
  const wideEditor = panelWidth >= 500;
  const left = Math.max(16, Math.min(width - panelWidth - 16, anchor.x + anchor.width - panelWidth));
  const top = Math.max(16, Math.min(height - panelHeight - 16, anchor.y + anchor.height / 2 - panelHeight / 2));
  const offsetX = anchor.x + anchor.width / 2 - (left + panelWidth / 2);
  const offsetY = anchor.y + anchor.height / 2 - (top + panelHeight / 2);
  const mapHeight = Math.max(150, panelHeight - (wideEditor ? 230 : 305));
  const locationPoint = coordinates(locationValues.latitude, locationValues.longitude);

  function updateLocation(patch: Partial<ReviewDraft>) {
    setLocationError('');
    setLocationValues((current) => ({ ...current, ...patch }));
  }

  function confirmLocation() {
    if (!locationPoint) {
      setLocationError('Introduce una latitud entre −90 y 90 y una longitud entre −180 y 180.');
      return;
    }
    onChange({ latitude: locationValues.latitude, longitude: locationValues.longitude });
    onClose();
  }

  useEffect(() => {
    progress.set(withTiming(1, { duration: reduceMotion ? 0 : 300, easing: Easing.out(Easing.cubic) }));
  }, [progress, reduceMotion]);

  const entrance = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0.85, 1]),
    transform: [
      { translateX: interpolate(progress.get(), [0, 1], [offsetX, 0]) },
      { translateY: interpolate(progress.get(), [0, 1], [offsetY, 0]) },
      { scaleX: interpolate(progress.get(), [0, 1], [Math.min(anchor.width / panelWidth, 1), 1]) },
      { scaleY: interpolate(progress.get(), [0, 1], [Math.min(anchor.height / panelHeight, 1), 1]) },
    ],
  }));

  return (
    <Modal transparent visible statusBarTranslucent animationType="none" onRequestClose={onClose}>
      <View style={styles.locationOverlay}>
        <View nativeID="admin-location-veil" pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, { backgroundColor: `${theme.background}44` }]} />
        <Pressable pointerEvents="auto" accessible={false} aria-hidden style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View style={[styles.locationOverlayPanel, { left, top, width: panelWidth, height: panelHeight }, entrance]}>
          <GlassSurface nativeID="admin-location-editor" accessibilityViewIsModal role="dialog" aria-label="Editar ubicación" style={[styles.locationEditorGlass, { backgroundColor: theme.detailGlass, borderColor: theme.glassBorder }]}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.locationEditorContent}>
              <View style={styles.cardHeading}>
                <MapPin size={18} color={theme.accent} aria-hidden />
                <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text }]}>Editar ubicación</Text>
              </View>
              <Text style={[styles.secondary, { color: theme.muted }]}>Desplaza el mapa y selecciona o arrastra el marcador.</Text>
              <View style={[styles.locationEditorMap, { height: mapHeight, backgroundColor: theme.track }]}>
                <LocationMap
                  coordinate={locationPoint ?? point}
                  height="100%"
                  onSelect={disabled ? undefined : (coordinate) => updateLocation({
                    latitude: String(coordinate.latitude),
                    longitude: String(coordinate.longitude),
                  })}
                />
              </View>
              <CoordinateEditor values={locationValues} disabled={disabled} onChange={updateLocation} horizontal={wideEditor} />
              <InlineError message={locationError} />
              <View style={styles.buttonRow}>
                <LocationAction label="Cancelar" color={theme.danger} disabled={disabled} onPress={onClose} />
                <LocationAction label="Listo" color={theme.accent} disabled={disabled} onPress={confirmLocation} />
              </View>
            </ScrollView>
          </GlassSurface>
        </Animated.View>
      </View>
    </Modal>
  );
}

function LocationAction({ label, color, disabled, onPress }: { label: string; color: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.glassAction, { opacity: pressed || disabled ? 0.6 : 1 }]}>
      <GlassSurface nativeID={`admin-location-${label === 'Listo' ? 'confirm' : 'cancel'}`} pointerEvents="none" variant="clear"
        effect={{ tint: color, disabled }} style={[styles.button, styles.glassPill, { backgroundColor: `${color}26`, borderColor: `${color}66` }]}>
        <Text style={[styles.fieldLabel, styles.buttonText, { color }]}>{label}</Text>
      </GlassSurface>
    </Pressable>
  );
}

function PendingChanges({ fields, saving, canSave, onSave, onDiscard, onMeasure, compact }: {
  fields: string[];
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onMeasure: (width: number) => void;
  compact: boolean;
}) {
  const theme = useAdminTheme();
  const colors = useTheme();
  const [labelWidth, setLabelWidth] = useState(0);
  const [buttonsWidth, setButtonsWidth] = useState(0);
  useEffect(() => {
    if (buttonsWidth && (compact || labelWidth)) {
      onMeasure(Math.ceil(buttonsWidth + (compact ? 0 : labelWidth + 6) + 14));
    }
  }, [buttonsWidth, compact, labelWidth, onMeasure]);
  return (
    <View nativeID="admin-pending-changes" style={[styles.pendingBanner, compact && styles.pendingBannerCompact]}>
      {!compact && <View style={styles.pendingCopy} onLayout={(event) => setLabelWidth(event.nativeEvent.layout.width)}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" accessibilityLabel={fields.length ? `Cambios sin guardar: ${fields.join(', ')}` : 'Editar incidencia'} numberOfLines={1} style={[styles.fieldLabel, { color: theme.text }]}>{fields.length ? 'Cambios sin guardar' : 'Editar incidencia'}</Text>
      </View>}
      <View style={styles.pendingButtons} onLayout={(event) => setButtonsWidth(event.nativeEvent.layout.width)}>
        <ActionButton compact id="admin-review-edit-discard" label={fields.length ? 'Deshacer' : 'Cancelar'} accessibilityLabel={fields.length ? 'Deshacer cambios' : 'Cancelar edición'} icon={compact ? <X size={18} color={theme.text} aria-hidden /> : undefined} glass disabled={saving} onPress={onDiscard} />
        <ActionButton compact id="admin-review-edit" label="Confirmar" accessibilityLabel="Confirmar cambios" icon={compact ? <Check size={18} color={colors.accentContrast} aria-hidden /> : undefined} glass subtle={false} tone="primary" busy={saving} disabled={!canSave || saving} onPress={onSave} />
      </View>
    </View>
  );
}

function LeaveChangesDialog({ saving, canSave, error, onSave, onDiscard, onStay }: {
  saving: boolean;
  canSave: boolean;
  error: string;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  const theme = useAdminTheme();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <Modal transparent visible onRequestClose={onStay}>
      <View style={[styles.dialogBackdrop, { paddingTop: Math.max(top, 16), paddingBottom: Math.max(bottom, 16) }]}>
        <View nativeID="admin-leave-changes" accessibilityViewIsModal role="alertdialog" aria-labelledby="admin-leave-changes-title" style={[styles.dialog, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <ScrollView contentContainerStyle={styles.dialogContent} bounces={false}>
            <Text nativeID="admin-leave-changes-title" accessibilityRole="header" style={[styles.dialogTitle, { color: theme.text }]}>¿Salir con cambios sin guardar?</Text>
            <Text style={[styles.description, { color: theme.muted }]}>Puedes guardar los cambios antes de salir, descartarlos o seguir editando.</Text>
            <InlineError message={error} />
            <View style={styles.dialogActions}>
              <ActionButton id="admin-leave-save" label="Confirmar cambios y salir" tone="primary" busy={saving} disabled={!canSave || saving} onPress={onSave} />
              <ActionButton id="admin-leave-stay" label="Seguir editando" disabled={saving} onPress={onStay} />
              <ActionButton id="admin-leave-discard" label="Salir sin guardar" tone="danger" disabled={saving} onPress={onDiscard} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function DetailHeading({ title, status, backLabel, onBack, editable = false, editing = false, editDisabled = false, onEdit, pending, pendingKey }: {
  title: string;
  status?: string | null;
  backLabel: string;
  onBack: () => void;
  editable?: boolean;
  editing?: boolean;
  editDisabled?: boolean;
  onEdit?: () => void;
  pending?: (onMeasure: (width: number) => void, compact: boolean, layoutKey: string) => ReactNode;
  pendingKey?: string;
}) {
  const theme = useAdminTheme();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(editing ? 1 : 0);
  const contentOpacity = useSharedValue(editing ? 1 : 0);
  const [headingWidth, setHeadingWidth] = useState(0);
  const [measurement, setMeasurement] = useState<{ key: string; width: number }>();
  const compact = headingWidth < 330;
  const layoutKey = `${headingWidth}-${pendingKey}-${compact}`;
  const measuredWidth = measurement?.key === layoutKey ? measurement.width : 0;
  const minTitleWidth = headingWidth < 220 ? 0 : headingWidth < 330 ? 40 : 90;
  const bannerWidth = Math.max(44, Math.min(measuredWidth || (compact ? 90 : 360), headingWidth - 78 - minTitleWidth));
  const availableTitleWidth = headingWidth - 58 - (editing ? bannerWidth + 20 : 60);
  const hideStatus = editing && availableTitleWidth < 190;
  const measureBanner = useCallback((width: number) => {
    setMeasurement((current) => current?.key === layoutKey && Math.abs(current.width - width) < 1 ? current : { key: layoutKey, width });
  }, [layoutKey]);

  useEffect(() => {
    progress.set(withTiming(editing ? 1 : 0, { duration: reduceMotion ? 0 : 340, easing: Easing.out(Easing.cubic) }));
    contentOpacity.set(editing
      ? withDelay(reduceMotion ? 0 : 340, withTiming(1, { duration: reduceMotion ? 0 : 110 }))
      : withTiming(0, { duration: reduceMotion ? 0 : 80 }));
  }, [contentOpacity, editing, progress, reduceMotion]);

  const glassMotion = useAnimatedStyle(() => ({
    width: interpolate(progress.get(), [0, 1], [44, bannerWidth]),
    height: 44,
    right: 24,
    top: 16,
    borderRadius: interpolate(progress.get(), [0, 1], [22, 16]),
  }));
  const pencilMotion = useAnimatedStyle(() => ({ opacity: 1 - Math.min(progress.get() * 3, 1) }));
  const bannerMotion = useAnimatedStyle(() => ({ opacity: contentOpacity.get() }));

  return (
    <GlassSurface
      nativeID="admin-incident-heading"
      style={[styles.card, { backgroundColor: theme.detailGlass, borderColor: theme.detailGlassBorder }]}
      onLayout={(event) => setHeadingWidth(Math.max(0, event.nativeEvent.layout.width - 32))}>
      <View style={styles.heading}>
        <GlassAction
          nativeID="admin-detail-back"
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={onBack}
          style={({ pressed }) => [styles.back, { borderColor: theme.border, backgroundColor: theme.glass, opacity: pressed ? 0.7 : 1 }]}>
          <View pointerEvents="none" aria-hidden style={styles.backIcon}><ArrowLeft size={21} color={theme.text} /></View>
        </GlassAction>
        <View nativeID="admin-heading-title" style={[styles.headingTitle, (editable || editing) && { paddingRight: editing ? bannerWidth + 20 : 60 }, editing && styles.headingTitleEditing]}>
          <Text accessibilityRole="header" accessibilityLabel={hideStatus && status ? `${title}, ${incidentStatus(status)}` : title} selectable numberOfLines={editing ? 1 : undefined} style={[styles.title, { color: theme.text }]}>{title}</Text>
          {status && !hideStatus && <View style={styles.badge}><StatusPill status={status} /></View>}
        </View>
      </View>
      {(editable || editing) && headingWidth > 0 && (
        <>
          {!editing && <View nativeID="admin-heading-title-blur" pointerEvents="none" aria-hidden style={styles.headingBlur} />}
          <Animated.View style={[styles.editGlassPosition, glassMotion]}>
            <GlassSurface variant="clear" effect={editing ? undefined : { tint: theme.accent, disabled: editDisabled }} style={[styles.editGlassSurface, { backgroundColor: editing ? theme.glass : `${theme.accent}66`, borderColor: editing ? theme.glassBorder : `${theme.accent}99` }]}>
              <Animated.View pointerEvents={editing ? 'none' : 'auto'} accessibilityElementsHidden={editing} importantForAccessibility={editing ? 'no-hide-descendants' : 'auto'} aria-hidden={editing} style={[styles.pencilPosition, pencilMotion]}>
                <Pressable
                  nativeID="admin-edit-incident"
                  accessibilityRole="button"
                  accessibilityLabel="Editar incidencia"
                  accessibilityState={{ disabled: editDisabled || editing }}
                  disabled={editDisabled || editing}
                  onPress={onEdit}
                  style={({ pressed }) => [styles.editButton, { opacity: pressed || editDisabled ? 0.55 : 1 }]}>
                  <Pencil size={19} color={theme.text} aria-hidden />
                </Pressable>
              </Animated.View>
              <Animated.View
                pointerEvents={editing ? 'auto' : 'none'}
                accessibilityElementsHidden={!editing}
                importantForAccessibility={editing ? 'auto' : 'no-hide-descendants'}
                style={[styles.bannerPosition, { width: Math.max(0, bannerWidth - 2) }, bannerMotion]}>
                {pending?.(measureBanner, compact, layoutKey)}
              </Animated.View>
            </GlassSurface>
          </Animated.View>
        </>
      )}
    </GlassSurface>
  );
}

function DetailCard({ id, title, icon, children, style }: { id: string; title: string; icon?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useAdminTheme();
  return (
    <GlassSurface nativeID={id} style={[styles.card, { backgroundColor: theme.detailGlass, borderColor: theme.detailGlassBorder }, style]}>
      <View style={styles.cardHeading}>
        {icon}
        <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
      </View>
      {children}
    </GlassSurface>
  );
}

function AssignmentValue({ label, value }: { label: string; value: string }) {
  const theme = useAdminTheme();
  return <View style={styles.editorLabel}>
    <Text style={[styles.secondary, { color: theme.muted }]}>{label}</Text>
    <GlassSurface variant="clear" style={[styles.assignmentValue, styles.nestedGlass, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
      <Text selectable style={[styles.fieldLabel, { color: theme.text }]}>{value}</Text>
    </GlassSurface>
  </View>;
}

function AssignmentPerson({ name, label = 'Personal encargado' }: { name: string; label?: string }) {
  const theme = useAdminTheme();
  return <View style={styles.editorLabel}>
    <Text style={[styles.secondary, { color: theme.muted }]}>{label}</Text>
    <GlassSurface variant="clear" style={[styles.assignmentPerson, styles.nestedGlass, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
      <View style={[styles.assignmentAvatar, { backgroundColor: theme.accentSoft }]}><UserRound size={18} color={theme.accent} aria-hidden /></View>
      <View style={styles.grow}>
        <Text selectable style={[styles.fieldLabel, { color: theme.text }]}>{name}</Text>
        <Text style={[styles.secondary, { color: theme.muted }]}>Técnico asignado</Text>
      </View>
    </GlassSurface>
  </View>;
}

function DetailDate({ label, value, finalized = false }: { label: string; value: string | null; finalized?: boolean }) {
  const theme = useAdminTheme();
  const DateIcon = finalized ? CircleCheck : CalendarDays;
  return (
    <View style={styles.dateField}>
      <Text style={[styles.secondary, { color: theme.muted }]}>{label}</Text>
      <GlassSurface variant="clear" style={[styles.detailDateValue, styles.nestedGlass, { backgroundColor: finalized ? `${theme.success}1A` : theme.glass, borderColor: theme.glassBorder }]}>
        <DateIcon size={18} color={finalized ? theme.success : theme.accent} aria-hidden />
        <Text selectable style={[styles.fieldLabel, styles.detailDateText, { color: finalized ? theme.success : theme.text }]}>{formatDate(value)}</Text>
      </GlassSurface>
    </View>
  );
}

function CoordinateEditor({ values, disabled, onChange, horizontal = false }: { values: ReviewDraft; disabled: boolean; onChange: (patch: Partial<ReviewDraft>) => void; horizontal?: boolean }) {
  const theme = useAdminTheme();
  return (
    <View style={[styles.editor, horizontal && styles.editorHorizontal]}>
      {([['latitude', 'Latitud'], ['longitude', 'Longitud']] as const).map(([key, label]) => (
        <View key={key} style={[styles.editorLabel, horizontal && styles.editorColumn]}>
          <Text style={[styles.secondary, { color: theme.muted }]}>{label}</Text>
          <GlassSurface variant="clear" style={[styles.coordinateGlass, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
          <TextInput
            accessibilityLabel={label}
            editable={!disabled}
            value={values[key]}
            inputMode="decimal"
            onChangeText={(value) => onChange({ [key]: value })}
            style={[styles.input, styles.coordinateInput, { color: theme.text }]}
          />
          </GlassSurface>
        </View>
      ))}
    </View>
  );
}

const PinnedTicket = memo(function PinnedTicket({ incident, retry, cover }: { incident: IncidentDetail; retry: () => void; cover?: ImageSource }) {
  const reduceMotion = useReducedMotion();
  const { height } = useWindowDimensions();
  const slot = useRef<View>(null);
  const [fromBottom, setFromBottom] = useState<number | null>(null);
  const progress = useSharedValue(reduceMotion ? 4 : 0);

  useFocusEffect(useCallback(() => {
    if (reduceMotion) {
      progress.set(4);
      return;
    }
    let active = true;
    progress.set(0);
    setFromBottom(null);
    const frame = requestAnimationFrame(() => {
      slot.current?.measureInWindow((_x, y) => {
        if (active) setFromBottom(Math.max(0, height - y));
      });
    });
    return () => { active = false; cancelAnimationFrame(frame); progress.set(0); };
  }, [height, progress, reduceMotion]));

  useEffect(() => {
    if (reduceMotion || fromBottom === null) return;
    // La subida y el asentamiento coinciden con la pila; después entra la chincheta.
    progress.set(withSequence(
      withTiming(1, { duration: TICKET_BOTTOM_RISE_DURATION, easing: Easing.out(Easing.quad) }),
      withTiming(2, { duration: TICKET_SETTLE_DURATION, easing: Easing.out(Easing.quad) }),
      withTiming(3, { duration: 210, easing: Easing.in(Easing.quad) }),
      withTiming(4, { duration: 140, easing: Easing.out(Easing.cubic) }),
    ));
  }, [fromBottom, progress, reduceMotion]);

  const ticketEntrance = useAnimatedStyle(() => {
    return {
      opacity: reduceMotion || fromBottom !== null ? 1 : 0,
      transform: [{ translateY: interpolate(Math.min(progress.get(), 2), [0, 1, 2], [fromBottom ?? 0, TICKET_OVERSHOOT, 0]) }],
    };
  });
  const pinEntrance = useAnimatedStyle(() => {
    const drop = Math.max(0, progress.get() - 2);
    return {
      opacity: Math.min(drop * 3, 1),
      transform: [
        { translateX: interpolate(drop, [0, 1, 2], [10, -1, 0]) },
        { translateY: interpolate(drop, [0, 1, 2], [-27, 2, 0]) },
      ],
    };
  });
  const shadowEntrance = useAnimatedStyle(() => ({ opacity: Math.min(Math.max(0, (progress.get() - 2.6) / 0.4), 1) }));

  return (
    <View ref={slot} collapsable={false} style={styles.pinnedTicket}>
      <Animated.View style={ticketEntrance}>
        <TicketDetail incident={incident} cover={cover} detail={{ state: { status: 'success', data: incident }, retry }} />
      </Animated.View>
      <View pointerEvents="none" aria-hidden style={styles.pin}>
        <Animated.View style={[styles.pinShadow, shadowEntrance]} />
        <Animated.View style={[StyleSheet.absoluteFill, pinEntrance]}>
          <View style={styles.pinBody}>
            <View style={styles.pinNeedle} />
            <View style={styles.pinFoot} />
            <View style={styles.pinStem} />
            <View style={styles.pinCap}><View style={styles.pinGloss} /></View>
          </View>
        </Animated.View>
      </View>
    </View>
  );
});

function ReadFailure({ message, retryable, retry }: { message: string; retryable: boolean; retry: () => void }) {
  return (
    <DetailCard id="admin-card-detail-error" title="Detalle de incidencia">
      <InlineError message={message} />
      {retryable && <ActionButton label="Reintentar" onPress={retry} />}
    </DetailCard>
  );
}

function InlineError({ message }: { message?: string }) {
  const theme = useAdminTheme();
  return message ? <Text accessibilityRole="alert" style={[styles.secondary, { color: theme.danger, fontWeight: '700' }]}>{message}</Text> : null;
}

function ActionButton({ id, label, accessibilityLabel, icon, tone, glass = true, subtle = true, compact = false, busy, disabled, onPress }: {
  id?: string;
  label: string;
  accessibilityLabel?: string;
  icon?: ReactNode;
  tone?: 'primary' | 'danger';
  glass?: boolean;
  subtle?: boolean;
  compact?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useAdminTheme();
  const colors = useTheme();
  const primary = tone === 'primary';
  const tinted = glass && primary && !subtle;
  const foreground = glass
    ? (tinted ? colors.accentContrast : subtle ? (tone === 'danger' ? theme.danger : theme.accent) : theme.text)
    : (primary ? theme.background : tone === 'danger' ? theme.danger : theme.accent);
  const buttonColors = {
    backgroundColor: glass ? (tinted ? colors.filterGlassActive : theme.glass) : (primary ? theme.accent : theme.surface),
    borderColor: glass ? (tinted ? `${theme.accent}80` : theme.glassBorder) : (primary ? theme.accent : theme.border),
  };
  const content = (
    <>
      {busy && <ActivityIndicator size="small" color={foreground} />}
      {icon ? (!busy && icon) : <Text numberOfLines={compact ? 1 : undefined} style={[styles.fieldLabel, styles.buttonText, { color: foreground }]}>{label}</Text>}
    </>
  );
  return (
    <Pressable
      nativeID={id}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [glass ? styles.glassAction : [styles.button, buttonColors], { opacity: pressed || (disabled && !busy) ? 0.55 : 1 }]}>
      {glass ? (
        <GlassSurface pointerEvents="none" style={[styles.button, styles.glassPill, compact && styles.compactButton, buttonColors]}>
          {tinted && <View aria-hidden style={[StyleSheet.absoluteFill, styles.glassPill, { backgroundColor: `${colors.filterGlassActive}D9` }]} />}
          {content}
        </GlassSurface>
      ) : content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  detailScrollContent: { flexGrow: 1 },
  content: { width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center', paddingBottom: 70, gap: 24 },
  pendingBanner: { height: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 6 },
  pendingBannerCompact: { justifyContent: 'center' },
  pendingCopy: { flexShrink: 1, minWidth: 0, paddingLeft: 6 },
  pendingButtons: { flexDirection: 'row', flexShrink: 0, gap: 4 },
  dialogBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: '#101D228F' },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '100%', flexShrink: 1, borderRadius: 16, borderCurve: 'continuous', borderWidth: 1 },
  dialogContent: { padding: 20, gap: 12 },
  dialogTitle: { fontSize: 20, lineHeight: 27, fontWeight: '800' },
  dialogActions: { gap: 8 },
  locationOverlay: { flex: 1 },
  locationOverlayPanel: { position: 'absolute' },
  locationEditorGlass: { flex: 1, borderWidth: 1, borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden' },
  locationEditorContent: { padding: 16, gap: 10 },
  locationEditorMap: { overflow: 'hidden', borderRadius: 14, borderCurve: 'continuous' },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, minHeight: 44 },
  headingBlur: { position: 'absolute', top: 16, right: 16, width: 95, height: 48 },
  editGlassPosition: { position: 'absolute', zIndex: 3 },
  editGlassSurface: { flex: 1, overflow: 'hidden', borderRadius: 22, borderWidth: 1 },
  pencilPosition: { position: 'absolute', right: 0, top: 0 },
  editButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  bannerPosition: { position: 'absolute', top: 0, left: 0 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 22 },
  backIcon: { position: 'relative', zIndex: 1, alignItems: 'center', justifyContent: 'center' },
  headingTitle: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  headingTitleEditing: { flexWrap: 'nowrap' },
  title: { flexShrink: 1, fontSize: 34, lineHeight: 42, fontWeight: '800', letterSpacing: -1 },
  badge: { alignSelf: 'center' },
  shortSkeleton: { width: '62%', height: 44, borderRadius: 12 },
  detailSkeleton: { height: 270, borderRadius: 16 },
  moduleGroup: { gap: MODULE_GAP },
  across: { flexDirection: 'row', alignItems: 'flex-start' },
  alignedColumns: { flexDirection: 'row', alignItems: 'stretch' },
  grow: { flex: 1, minWidth: 0 },
  expand: { flexGrow: 1 },
  overviewLayer: { zIndex: 2 },
  fieldLayer: { zIndex: 3 },
  menuLayer: { zIndex: 1 },
  historyAside: { width: HISTORY_WIDTH },
  locationAside: { width: LOCATION_WIDTH },
  evidenceColumn: { gap: 10 },
  evidenceAside: { width: '36%', minWidth: 176, maxWidth: 280 },
  imageFrame: { overflow: 'hidden', borderRadius: 16, borderCurve: 'continuous', borderWidth: 1 },
  imageContent: { backgroundColor: 'transparent', borderRadius: 0 },
  mapFrame: { minHeight: 156, position: 'relative', overflow: 'hidden', borderRadius: 12, borderCurve: 'continuous' },
  card: { padding: 16, borderRadius: 16, borderCurve: 'continuous', borderWidth: 1, gap: 12 },
  compactCard: { padding: 12, gap: 8 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.25 },
  description: { fontSize: 14, lineHeight: 21 },
  overviewDescription: { fontSize: 16, lineHeight: 24 },
  secondary: { fontSize: 12, lineHeight: 17 },
  field: { gap: 2 },
  dateFields: { flexDirection: 'row', gap: 8 },
  dateField: { flex: 1, minWidth: 0, gap: 4 },
  detailDateValue: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 10 },
  detailDateText: { flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16 },
  finalizedSection: { borderTopWidth: 1, paddingTop: 8, marginTop: 2 },
  assignmentValue: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10 },
  assignmentPerson: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10 },
  nestedGlass: { borderWidth: 1, borderCurve: 'continuous' },
  assignmentAvatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  inlineEdit: { minHeight: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10, borderRadius: 10 },
  coordinateGlass: { borderWidth: 1, borderRadius: 10, borderCurve: 'continuous', overflow: 'hidden' },
  coordinateInput: { borderWidth: 0, backgroundColor: 'transparent' },
  fieldLabel: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  editor: { gap: 10 },
  editorHorizontal: { flexDirection: 'row' },
  editorColumn: { flex: 1, minWidth: 0 },
  editorLabel: { gap: 4 },
  input: { minHeight: 42, paddingHorizontal: 10, borderRadius: 10, borderCurve: 'continuous', borderWidth: 1, fontSize: 13 },
  reasonInput: { minHeight: 86, paddingVertical: 8, textAlignVertical: 'top', borderWidth: 0, backgroundColor: 'transparent' },
  reasonInputGlass: { borderRadius: 12, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  reviewActionsGlass: { borderRadius: 16, borderCurve: 'continuous', borderWidth: 1, padding: 8, gap: 8 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, flexGrow: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 10, borderWidth: 1, borderRadius: 12, borderCurve: 'continuous' },
  glassAction: { flexGrow: 1 },
  compactButton: { minHeight: 32, paddingHorizontal: 8 },
  glassPill: { borderRadius: 22 },
  buttonText: { flexShrink: 1, textAlign: 'center' },
  reviewSection: { borderTopWidth: 1, paddingTop: 12, gap: 9 },
  event: { flexDirection: 'row', gap: 10 },
  eventTrack: { width: 12, alignItems: 'center', paddingTop: 4, gap: 3 },
  eventDot: { width: 10, height: 10, borderRadius: 5 },
  eventLine: { width: 1, flex: 1 },
  eventCopy: { flex: 1, minWidth: 0, gap: 3, paddingBottom: 17 },
  lastEvent: { paddingBottom: 1 },
  eventTitle: { fontSize: 14, fontWeight: '700' },
  ticketColumn: { width: '100%', maxWidth: 350 },
  ticketColumnAside: { flexBasis: 350, flexShrink: 1 },
  pinnedTicket: { marginTop: 17, position: 'relative' },
  pin: { position: 'absolute', top: -24, left: '54%', width: 42, height: 46, zIndex: 2 },
  pinShadow: { position: 'absolute', bottom: 7, left: 11, width: 19, height: 3, borderRadius: 5, backgroundColor: 'rgba(58, 26, 25, 0.17)', boxShadow: '0 2px 5px rgba(45, 19, 18, 0.28)' },
  pinBody: { position: 'absolute', left: 6, top: 1, width: 29, height: 39, transform: [{ rotate: '26deg' }] },
  pinNeedle: { position: 'absolute', top: 23, left: 13, width: 3, height: 15, borderRadius: 2, backgroundColor: '#7D7371' },
  pinFoot: { position: 'absolute', top: 18, left: 2, width: 24, height: 10, borderRadius: 8, backgroundColor: '#A52334', borderTopWidth: 2, borderTopColor: '#F37472' },
  pinStem: { position: 'absolute', top: 8, left: 9, width: 11, height: 14, borderRadius: 4, backgroundColor: '#CE3C46', borderLeftWidth: 2, borderLeftColor: '#F47774' },
  pinCap: { position: 'absolute', top: 0, left: 4, width: 21, height: 13, borderRadius: 9, backgroundColor: '#DD4851', borderTopColor: '#FF9690', borderTopWidth: 2, borderBottomWidth: 2, borderBottomColor: '#912536', boxShadow: '0 2px 3px rgba(91, 19, 28, 0.26)' },
  pinGloss: { position: 'absolute', top: 1, left: 4, width: 9, height: 4, borderRadius: 4, backgroundColor: '#F9857E', opacity: 0.75 },
});
