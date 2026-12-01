import { GlassAction } from '@/components/glass-action';
import { Link } from 'expo-router';
import { ArrowDown, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { GlassChip, GlassFilterGroup } from '@/components/glass-chip';
import { GlassSurface } from '@/components/glass-surface';
import { TicketPhoto } from '@/components/incident-ticket';
import { ProgressiveMapBlur } from '@/pages/explore/components/map-top-fade';
import { DateField } from '@/pages/incidents/components/date-field';
import { useIncidents, useIncidentFilterOptions, useIncidentSummary } from '@/pages/incidents/hooks/use-incidents';
import { parseDate, parseLocalDay } from '@/pages/incidents/incident-filters';
import { categories } from '@/pages/report/services/report-service';
import type { IncidentListItem } from '@/types/incidents';

import { useAdminIncidents } from './admin-incidents-context';
import { ADMIN_SIDEBAR_INSET } from './admin-shell';
import { groupCount, groupStatuses, inGroup, type StatusGroup } from './analytics';
import { GlassFilterMenu } from './glass-filter-menu';
import { incidentStatusOptions } from './incident-status';
import { Reveal, Skeleton } from './motion';
import { PendingReviewStack, STACK_SIZE } from './pending-review-stack';
import { StatusPill } from './status-pill';
import { useAdminTheme } from './theme';

const groups: { value: StatusGroup; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'inProgress', label: 'En gestión' },
  { value: 'finished', label: 'Finalizadas' },
];

const initialFilters = { group: 'all' as StatusGroup, query: '', category: '', status: '', from: '', to: '', priority: '', district: '', department: '' };
const priorities = [
  { value: 'LOW', label: 'Baja' }, { value: 'MEDIUM', label: 'Media' },
  { value: 'HIGH', label: 'Alta' }, { value: 'CRITICAL', label: 'Crítica' },
];
const GRID_BATCH = 12;
const REVIEW_WIDTH = 320;
const WIDE_REVIEW_WIDTH = 380;
const COLUMN_GAP = 24;
const PANEL_PADDING = 14;
const GRID_GAP = 12;
const BOTTOM_GAP = 24;
const REVEAL_DURATION = 850;

function IncidentCard({ incident, minHeight }: { incident: IncidentListItem; minHeight: number }) {
  const theme = useAdminTheme();
  const title = incident.title?.trim() || 'Incidencia sin título';
  const category = categories.find((item) => item.value === incident.category)?.label;
  const date = parseDate(incident.registeredAt);
  const metadata = [category, date?.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ');

  return (
    <Link href={`/operator/incident/${incident.id}`} asChild>
      <Pressable
        nativeID={`admin-list-incident-${incident.id}`}
        accessibilityRole="link"
        style={({ pressed }) => [styles.cardLink, pressed && styles.pressed]}>
        <GlassSurface nativeID={`admin-list-surface-${incident.id}`} style={[styles.card, { minHeight, backgroundColor: theme.cardGlass, borderColor: theme.cardEdge }]}>
          <TicketPhoto compact />
          <View style={styles.cardBody}>
            <Text numberOfLines={2} style={[styles.cardTitle, { color: theme.text }]}>{title}</Text>
            {!!metadata && <Text numberOfLines={1} style={[styles.meta, { color: theme.muted }]}>{metadata}</Text>}
            {!!incident.normalizedAddress && (
              <Text numberOfLines={1} style={[styles.meta, { color: theme.muted }]}>{incident.normalizedAddress}</Text>
            )}
            <View style={styles.cardStatus}><StatusPill status={incident.status} /></View>
          </View>
        </GlassSurface>
      </Pressable>
    </Link>
  );
}

export default function AdminIncidentsScreen() {
  const theme = useAdminTheme();
  const { width } = useWindowDimensions();
  const { revision } = useAdminIncidents();
  const [filters, setFilters] = useState(initialFilters);
  const [query, setQuery] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const blurOpacity = useSharedValue(0);
  const scrollRef = useRef<ScrollView>(null);
  const screenRef = useRef<View>(null);
  const panelRef = useRef<View>(null);
  const screenTop = useRef(0);
  const panelTop = useRef<number | null>(null);
  const panelHeight = useRef(0);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const pendingReveal = useRef(false);
  const scrollAnimation = useRef<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [panelMinHeight, setPanelMinHeight] = useState(0);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(filters.query), 220);
    return () => clearTimeout(timeout);
  }, [filters.query]);

  const since = parseLocalDay(filters.from);
  const lastDay = parseLocalDay(filters.to);
  const invalidDates = Boolean(since && lastDay && since > lastDay);
  if (lastDay) lastDay.setDate(lastDay.getDate() + 1);

  const searchPending = query !== filters.query;
  const { state, retry, loadMore } = useIncidents({
    size: GRID_BATCH,
    statuses: filters.status ? [filters.status] : groupStatuses[filters.group],
    category: filters.category,
    query,
    since: since?.toISOString(),
    until: lastDay?.toISOString(),
    priority: filters.priority,
    district: filters.district,
    department: filters.department,
    includeTotal: true,
  }, !invalidDates && !searchPending, revision);

  const { state: pending } = useIncidents({ size: STACK_SIZE, statuses: ['REPORTED'] }, true, revision);
  const { state: summary } = useIncidentSummary(undefined, revision);
  const { state: filterOptions, retry: retryFilterOptions } = useIncidentFilterOptions(revision);
  const page = state.status === 'success' ? state.data : null;
  const blurStyle = useAnimatedStyle(() => ({ opacity: blurOpacity.get() }));
  const visible = page?.items ?? [];
  const total = page?.totalElements ?? 0;
  const advancedCount = Number(Boolean(filters.category)) + Number(Boolean(filters.status)) + Number(Boolean(filters.from || filters.to))
    + Number(Boolean(filters.priority)) + Number(Boolean(filters.district)) + Number(Boolean(filters.department));
  const filtering = advancedCount > 0 || !!filters.query.trim() || filters.group !== 'all';
  const compact = width < 1100;
  const horizontalPadding = compact ? 20 : 42;
  const contentWidth = width - ADMIN_SIDEBAR_INSET - horizontalPadding * 2;
  const sideBySide = contentWidth >= 810;
  const reviewWidth = Math.min(WIDE_REVIEW_WIDTH, REVIEW_WIDTH + Math.max(0, (contentWidth - 1000) * 0.15));
  const resultsWidth = sideBySide ? contentWidth - reviewWidth - COLUMN_GAP : contentWidth;
  const gridWidth = resultsWidth - PANEL_PADDING * 2;
  const twoColumns = gridWidth >= 502;
  const cardWidth = twoColumns ? '49%' : '100%';
  const firstPageRows = Math.ceil(GRID_BATCH / (twoColumns ? 2 : 1));
  const cardMinHeight = total > GRID_BATCH && visible.length >= GRID_BATCH
    ? Math.max(116, Math.min(196, Math.ceil((panelMinHeight - PANEL_PADDING - 44 - (firstPageRows - 1) * GRID_GAP) / firstPageRows)))
    : 116;
  const scrollViewportHeight = viewportHeight;

  useEffect(() => {
    blurOpacity.set(withTiming(page?.nextPageToken ? 1 : 0, { duration: reduceMotion ? 0 : REVEAL_DURATION }));
  }, [blurOpacity, page?.nextPageToken, reduceMotion]);

  function updateFilters(changes: Partial<typeof initialFilters>) {
    pendingReveal.current = false;
    setFilters((current) => ({ ...current, ...changes }));
  }

  const updatePanelViewport = useCallback((offset: number) => {
    if (panelTop.current === null || !panelHeight.current || !viewportHeight) return;
    setMoreBelow(panelTop.current + panelHeight.current - offset > viewportHeight - BOTTOM_GAP + 8);
  }, [viewportHeight]);

  function updateScrollPosition(offset: number, content: number, viewport: number) {
    scrollY.current = offset;
    contentHeight.current = content;
    if (panelTop.current === null || !panelHeight.current) setMoreBelow(content - viewport - offset > 8);
    updatePanelViewport(offset);
  }

  const measurePanel = useCallback(() => {
    screenRef.current?.measureInWindow((_x, y) => {
      screenTop.current = y;
      panelRef.current?.measureInWindow((_panelX, panelY) => {
        const top = panelY - screenTop.current + scrollY.current;
        panelTop.current = top;
        setPanelMinHeight(Math.max(0, viewportHeight - BOTTOM_GAP - top));
        updatePanelViewport(scrollY.current);
      });
    });
  }, [viewportHeight, updatePanelViewport]);

  function scrollForward(content = contentHeight.current) {
    const start = scrollY.current;
    const panelEnd = panelTop.current === null ? content : panelTop.current + panelHeight.current + BOTTOM_GAP;
    const target = Math.max(0, Math.min(content, panelEnd) - scrollViewportHeight);
    if (scrollAnimation.current !== null) cancelAnimationFrame(scrollAnimation.current);
    if (reduceMotion || target <= start) {
      scrollRef.current?.scrollTo({ y: target, animated: false });
      return;
    }
    const started = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / REVEAL_DURATION);
      const eased = 1 - (1 - progress) ** 3;
      scrollRef.current?.scrollTo({ y: start + (target - start) * eased, animated: false });
      scrollAnimation.current = progress < 1 ? requestAnimationFrame(step) : null;
    };
    scrollAnimation.current = requestAnimationFrame(step);
  }

  async function revealMore() {
    if (page?.loadingMore) return;
    const remaining = (panelTop.current ?? 0) + panelHeight.current + BOTTOM_GAP - scrollViewportHeight - scrollY.current;
    if (moreBelow && !page?.moreError && (!page?.nextPageToken || remaining > scrollViewportHeight * 0.25)) {
      scrollForward();
      return;
    }
    if (!page?.nextPageToken) return;
    pendingReveal.current = true;
    await loadMore();
  }

  useEffect(() => {
    if (page?.moreError || state.status !== 'success') pendingReveal.current = false;
  }, [page?.moreError, state.status]);

  useEffect(() => () => {
    if (scrollAnimation.current !== null) cancelAnimationFrame(scrollAnimation.current);
  }, []);

  useEffect(() => { if (viewportHeight) measurePanel(); }, [viewportHeight, width, advancedOpen, measurePanel]);

  return (
    <View ref={screenRef} style={styles.screen} onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}>
    <ScrollView
      nativeID="admin-incidents-scroll"
      ref={scrollRef}
      style={styles.screen}
      bounces={false}
      alwaysBounceVertical={false}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={() => {
        if (scrollAnimation.current !== null) cancelAnimationFrame(scrollAnimation.current);
        scrollAnimation.current = null;
      }}
      scrollEventThrottle={32}
      onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        if (panelTop.current !== null && panelHeight.current > 0) {
          const maxOffset = Math.max(0, panelTop.current + panelHeight.current + BOTTOM_GAP - layoutMeasurement.height);
          if (contentOffset.y > maxOffset + 1) {
            scrollRef.current?.scrollTo({ y: maxOffset, animated: false });
            updateScrollPosition(maxOffset, contentSize.height, layoutMeasurement.height);
            return;
          }
        }
        updateScrollPosition(contentOffset.y, contentSize.height, layoutMeasurement.height);
      }}
      onContentSizeChange={(_width, height) => {
        const previousHeight = contentHeight.current;
        updateScrollPosition(scrollY.current, height, scrollViewportHeight);
        if (pendingReveal.current && height > previousHeight + 1) {
          pendingReveal.current = false;
          requestAnimationFrame(() => requestAnimationFrame(() => scrollForward(height)));
        }
      }}
      contentContainerStyle={[styles.scrollContent, compact && styles.compactContent, { paddingHorizontal: horizontalPadding }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Incidencias</Text>
      <View style={[styles.layout, sideBySide && styles.twoSections]}>
        <View style={[styles.reviewColumn, { maxWidth: reviewWidth }]}>
          <PendingReviewStack incidents={pending.status === 'success' ? pending.data.items : []}
            loading={pending.status === 'loading'} error={pending.status === 'error'} />
        </View>

        <View style={[styles.results, sideBySide && styles.rightColumn]}>
          <View style={styles.filters}>
            <GlassFilterGroup accessibilityRole="radiogroup" accessibilityLabel="Grupo de estado" style={styles.chips}>
              {groups.map((option) => (
                <GlassChip
                  key={option.value}
                  nativeID={`admin-filter-${option.value}`}
                  clear
                  label={summary.status === 'success' ? option.label + ' ' + groupCount(summary.data, option.value) : option.label}
                  selected={filters.group === option.value}
                  onPress={() => updateFilters({
                    group: option.value,
                    status: inGroup(filters.status, option.value) ? filters.status : '',
                  })}
                />
              ))}
            </GlassFilterGroup>
            <View style={styles.searchRow}>
              <GlassSurface style={[styles.search, { backgroundColor: theme.glass, borderColor: theme.glassBorder }]}>
                <View aria-hidden><Search size={16} color={theme.muted} strokeWidth={1.8} /></View>
                <TextInput
                  nativeID="admin-incident-search"
                  accessibilityLabel="Buscar incidencias por título o dirección"
                  value={filters.query}
                  maxLength={200}
                  onChangeText={(query) => updateFilters({ query })}
                  placeholder="Buscar por título o dirección"
                  placeholderTextColor={theme.muted}
                  style={[styles.input, { color: theme.text }]}
                />
              </GlassSurface>
              <GlassChip
                nativeID="admin-advanced-filters"
                clear
                label={advancedCount ? `Filtros (${advancedCount})` : 'Filtros'}
                selected={advancedOpen}
                accessibilityRole="button"
                accessibilityLabel={advancedOpen ? 'Ocultar filtros avanzados' : 'Mostrar filtros avanzados'}
                onPress={() => setAdvancedOpen((open) => !open)}>
                <SlidersHorizontal size={15} color={advancedOpen ? theme.surface : theme.text} strokeWidth={1.8} />
              </GlassChip>
            </View>
            {advancedOpen && (
              <GlassSurface style={[styles.advanced, { borderColor: theme.glassBorder }]}>
                <View style={[styles.chips, styles.selectors]}>
                  <GlassFilterMenu id="category" label="Categoría" value={filters.category} options={categories} align="left" onChange={(category) => updateFilters({ category })} />
                  <GlassFilterMenu
                    id="status"
                    label="Estado"
                    value={filters.status}
                    options={incidentStatusOptions}
                    emptyLabel="Todos"
                    align={resultsWidth >= 400 ? 'left' : 'right'}
                    onChange={(status) => updateFilters({ status, group: !status || inGroup(status, filters.group) ? filters.group : 'all' })}
                  />
                  <GlassFilterMenu id="priority" label="Prioridad" value={filters.priority} options={priorities} align="left" onChange={(priority) => updateFilters({ priority })} />
                  {filterOptions.status === 'success' && <>
                    <GlassFilterMenu id="district" label="Distrito" value={filters.district} options={filterOptions.data.districts.map((value) => ({ value, label: value }))} align="left" onChange={(district) => updateFilters({ district })} />
                    <GlassFilterMenu id="department" label="Departamento" value={filters.department} options={filterOptions.data.departments.map((value) => ({ value, label: value }))} align="left" onChange={(department) => updateFilters({ department })} />
                  </>}
                </View>
                {filterOptions.status === 'loading' && <Text style={[styles.meta, { color: theme.muted }]}>Cargando distritos y departamentos…</Text>}
                {filterOptions.status === 'error' && <View><Text accessibilityRole="alert" style={[styles.meta, { color: theme.danger }]}>No se pudieron cargar los distritos y departamentos.</Text><GlassAction accessibilityRole="button" onPress={retryFilterOptions} style={styles.action}><Text style={[styles.actionText, { color: theme.accent }]}>Reintentar</Text></GlassAction></View>}
                {filterOptions.status === 'success' && filterOptions.data.districts.length === 0 && <Text style={[styles.meta, { color: theme.muted }]}>No hay distritos disponibles.</Text>}
                {filterOptions.status === 'success' && filterOptions.data.departments.length === 0 && <Text style={[styles.meta, { color: theme.muted }]}>No hay departamentos con asignaciones en curso.</Text>}
                <View style={styles.dates}>
                  <DateField label="Desde" value={filters.from} onChange={(from) => updateFilters({ from })} />
                  <DateField label="Hasta" value={filters.to} onChange={(to) => updateFilters({ to })} />
                </View>
                {invalidDates && (
                  <Text accessibilityRole="alert" style={[styles.meta, { color: theme.danger }]}>La fecha final debe ser igual o posterior a la inicial.</Text>
                )}
              </GlassSurface>
            )}
          </View>

          <View ref={panelRef} onLayout={(event) => { panelHeight.current = event.nativeEvent.layout.height; measurePanel(); }} nativeID="admin-incidents-card" style={[styles.panel, sideBySide && styles.panelStretch, { backgroundColor: theme.surface, minHeight: panelMinHeight, paddingBottom: page && !page.nextPageToken ? PANEL_PADDING : 0 }]}>
            {state.status === 'success' && (
              <View style={styles.panelHeader}>
                <Text accessibilityLiveRegion="polite" style={{ color: theme.muted, fontVariant: ['tabular-nums'] }}>
                  {total === 1 ? '1 incidencia' : total + ' incidencias'}
                </Text>
                {filtering && (
                  <GlassAction nativeID="admin-clear-filters" accessibilityRole="button" accessibilityLabel="Limpiar filtros" onPress={() => updateFilters(initialFilters)} style={[styles.action, styles.clearFilters]}>
                    <X aria-hidden size={16} color={theme.accent} strokeWidth={2} />
                    <Text style={[styles.actionText, { color: theme.accent }]}>Limpiar filtros</Text>
                  </GlassAction>
                )}
              </View>
            )}
            {state.status === 'loading' && !invalidDates && (
              <View accessibilityRole="progressbar" accessibilityLabel="Cargando incidencias" style={styles.loading}>
                <Skeleton style={styles.skeleton} />
                <Skeleton style={styles.skeleton} />
              </View>
            )}
            {state.status === 'error' && (
              <View style={styles.empty}>
                <Text accessibilityRole="alert" style={[styles.cardTitle, { color: theme.text }]}>{state.message}</Text>
                <GlassAction accessibilityRole="button" onPress={retry} style={styles.action}>
                  <Text style={[styles.actionText, { color: theme.accent }]}>Reintentar</Text>
                </GlassAction>
              </View>
            )}
            {(invalidDates || (state.status === 'success' && visible.length === 0)) && (
              <View style={styles.empty}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {invalidDates ? 'Revisa el intervalo de fechas' : filtering ? 'Ninguna incidencia coincide' : 'Todavía no hay incidencias'}
                </Text>
              </View>
            )}
            <View style={styles.grid}>
              {visible.map((incident, index) => (
                <Reveal key={incident.id} index={index < GRID_BATCH ? index : 0} distance={index < GRID_BATCH ? 14 : 0} duration={index < GRID_BATCH ? 560 : 0} style={{ width: cardWidth }}>
                  <IncidentCard incident={incident} minHeight={cardMinHeight} />
                </Reveal>
              ))}
            </View>
            {page?.moreError && <Text accessibilityRole="alert" style={[styles.meta, { color: theme.danger }]}>{page.moreError}</Text>}
            {state.status === 'success' && visible.length > 0 && (
              <View pointerEvents="box-none" nativeID="admin-incidents-bottom" style={[styles.panelBottom, { borderColor: theme.detailGlassBorder }]}>
                <Animated.View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, blurStyle]}>
                  <ProgressiveMapBlur edge="bottom" size={72} />
                </Animated.View>
                {(moreBelow || page?.nextPageToken) && (
                  <GlassAction nativeID="admin-incidents-more" accessibilityRole="button"
                    accessibilityLabel={page?.loadingMore ? 'Cargando incidencias' : page?.moreError ? 'Reintentar cargar incidencias' : 'Mostrar más incidencias'}
                    accessibilityState={{ busy: !!page?.loadingMore, disabled: !!page?.loadingMore }} disabled={!!page?.loadingMore}
                    onPress={() => void revealMore()} style={styles.more}>
                    <View pointerEvents="none" style={styles.moreIcon}>
                      {page?.loadingMore ? <ActivityIndicator size="small" color={theme.accent} /> : <ArrowDown size={22} strokeWidth={2.5} color={theme.accent} aria-hidden />}
                    </View>
                  </GlassAction>
                )}
              </View>
            )}
          </View>
        </View>
      </View>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: { paddingTop: 38, paddingBottom: BOTTOM_GAP, gap: 24 },
  compactContent: { paddingTop: 24 },
  title: { fontSize: 36, lineHeight: 44, fontWeight: '800', letterSpacing: -1.2 },
  layout: { gap: COLUMN_GAP },
  twoSections: { flexDirection: 'row', alignItems: 'stretch' },
  reviewColumn: { zIndex: 1, width: '100%' },
  results: { minWidth: 0, gap: 14 },
  rightColumn: { flex: 1 },
  filters: { gap: 10, zIndex: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  searchRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  search: { flex: 1, minWidth: 172, minHeight: 40, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, gap: 9, borderWidth: 1, borderRadius: 22 },
  input: { flex: 1, minWidth: 0, minHeight: 40, fontSize: 14 },
  advanced: { borderWidth: 1, borderRadius: 18, borderCurve: 'continuous', padding: 14, gap: 12 },
  selectors: { zIndex: 2 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  panel: { borderRadius: 20, borderCurve: 'continuous', padding: PANEL_PADDING, paddingBottom: 0 },
  panelStretch: { flexGrow: 1 },
  panelHeader: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: GRID_GAP, columnGap: '2%' },
  cardLink: { flexGrow: 1, borderRadius: 14, borderCurve: 'continuous' },
  pressed: { opacity: 0.76 },
  card: { flexGrow: 1, minHeight: 116, borderRadius: 14, borderCurve: 'continuous', borderWidth: 1, padding: 11, gap: 10, flexDirection: 'row', alignItems: 'center' },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  cardTitle: { fontSize: 14, lineHeight: 19, fontWeight: '700' },
  meta: { fontSize: 12, lineHeight: 16 },
  cardStatus: { alignSelf: 'flex-start', maxWidth: '100%', paddingTop: 3 },
  loading: { gap: 12 },
  skeleton: { height: 116, borderRadius: 14 },
  empty: { paddingHorizontal: 8, paddingVertical: 22, gap: 6 },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  clearFilters: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: { fontSize: 13, fontWeight: '700' },
  panelBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 2, height: 72, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 10, overflow: 'hidden', borderBottomWidth: 1, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  more: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  moreIcon: { zIndex: 1, position: 'relative', alignItems: 'center', justifyContent: 'center' },
});
