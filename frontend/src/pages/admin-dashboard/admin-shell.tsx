import { GlassAction } from '@/components/glass-action';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Link, useGlobalSearchParams, usePathname, useRouter, type Href, type LinkProps } from 'expo-router';
import { TabList, TabSlot, Tabs, TabTrigger } from 'expo-router/ui';
import { createContext, use, useCallback, useEffect, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { useAuth } from '@/context/AuthContext';
import { AdminLogoutButton } from './admin-logout-button';
import { useIncidents } from '@/pages/incidents/hooks/use-incidents';
import { AdminIncidentsProvider, useAdminIncidents } from '@/pages/admin-dashboard/admin-incidents-context';
import { relativeTime } from '@/pages/admin-dashboard/analytics';
import { GlassPanel } from '@/pages/admin-dashboard/glass-panel';
import { incidentStatus, incidentStatusTone } from '@/pages/admin-dashboard/incident-status';
import { Reveal } from '@/pages/admin-dashboard/motion';
import { OperatorExitGuardContext, type OperatorExitGuard } from '@/pages/admin-dashboard/operator-exit-guard';
import { AdminCanvasThemeContext, adminCanvasColors, useAdminTheme, type DarkCanvas } from '@/pages/admin-dashboard/theme';

const SIDEBAR_MARGIN = 12;
const SIDEBAR_WIDTH = 270;
const COMPACT_SIDEBAR_WIDTH = 64;
export const ADMIN_SIDEBAR_INSET = SIDEBAR_WIDTH + SIDEBAR_MARGIN * 2;
const ADMIN_COMPACT_SIDEBAR_INSET = COMPACT_SIDEBAR_WIDTH + SIDEBAR_MARGIN * 2;
const DETAIL_WIDTH_WITH_WIDE_SIDEBAR = 1068;
const GRID_CELL_SIZE = 22;
const SidebarLinkSurface = process.env.EXPO_OS === 'web' ? View : Pressable;
const incidentsHighlightEntrance = FadeIn.duration(180);

export function detailSidebarInset(windowWidth: number) {
  return windowWidth - ADMIN_SIDEBAR_INSET >= DETAIL_WIDTH_WITH_WIDE_SIDEBAR
    ? ADMIN_SIDEBAR_INSET
    : ADMIN_COMPACT_SIDEBAR_INSET;
}

type IconName = 'home' | 'explore' | 'incidents' | 'profile';
const iconPaths = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  explore: 'M9 18 3 21V6l6-3 6 3 6-3v15l-6 3-6-3Zm0 0V3m6 18V6',
  incidents: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  profile: 'M20 21a8 8 0 0 0-16 0M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
};
function Icon({ name, color }: { name: IconName; color: string }) {
  return <View aria-hidden><Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={iconPaths[name]} /></Svg></View>;
}

type NavLayout = { y: number; h: number };
const NavLayoutContext = createContext<((id: IconName, layout: NavLayout) => void) | null>(null);

type NavItemProps = { label: string; icon: IconName; href: Href; isFocused: boolean; compact: boolean; dismissTo: boolean };

function SidebarLink({ href, dismissTo, replace, children }: Pick<LinkProps, 'href' | 'dismissTo' | 'replace' | 'children'>) {
  const router = useRouter();
  const exitGuard = use(OperatorExitGuardContext);
  const onPress: LinkProps['onPress'] = (event) => {
    if (event.defaultPrevented) return;
    if ('button' in event && (event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)) return;
    const leave = () => {
      if (dismissTo) router.dismissTo(href);
      else if (replace) router.replace(href);
      else router.navigate(href);
    };
    if (exitGuard?.current?.(leave)) event.preventDefault();
  };
  return <Link href={href} dismissTo={dismissTo} replace={replace} asChild onPress={onPress}>{children}</Link>;
}

function NavItem({ label, icon, href, isFocused, compact, dismissTo }: NavItemProps) {
  const theme = useAdminTheme();
  const reportLayout = use(NavLayoutContext);
  const lift = useSharedValue(1);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!isFocused) return;
    if (!reduceMotion) lift.set(withSequence(withTiming(0.92, { duration: 80 }), withTiming(1, { duration: 140 })));
  }, [isFocused, lift, reduceMotion]);

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: lift.get() }] }));
  const color = isFocused ? theme.accent : theme.muted;

  return (
    <SidebarLink href={href} dismissTo={dismissTo}>
      <SidebarLinkSurface
        nativeID={`admin-nav-${icon}${isFocused ? '-selected' : ''}`}
        role="tab"
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: isFocused }}
        onLayout={(event: LayoutChangeEvent) => reportLayout?.(icon, { y: event.nativeEvent.layout.y, h: event.nativeEvent.layout.height })}
        style={{ minHeight: 48, paddingHorizontal: compact ? 0 : 16, borderRadius: 14, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: compact ? 'center' : 'flex-start', gap: 14 }}
      >
        <Animated.View style={iconStyle}><Icon name={icon} color={color} /></Animated.View>
        {!compact && <Text numberOfLines={1} style={{ color: isFocused ? theme.accent : theme.text, fontSize: 15, fontWeight: isFocused ? '700' : '600' }}>{label}</Text>}
      </SidebarLinkSurface>
    </SidebarLink>
  );
}

function NavGroup({ active, recent, children }: { active?: IconName; recent?: ReactNode; children: ReactNode }) {
  const theme = useAdminTheme();
  const reduceMotion = useReducedMotion();
  const [layouts, setLayouts] = useState<Partial<Record<IconName, NavLayout>>>({});
  const placed = useRef(false);
  const top = useSharedValue(0);
  const height = useSharedValue(48);
  const stretch = useSharedValue(1);
  const visible = useSharedValue(0);
  const target = active ? layouts[active] : undefined;
  const highlightList = active === 'incidents' && !!recent;
  const selection = { position: 'absolute', left: 0, right: 0, borderRadius: 14, borderCurve: 'continuous', backgroundColor: theme.glass } as const;

  const report = useCallback((id: IconName, layout: NavLayout) => {
    setLayouts((current) => (current[id]?.y === layout.y && current[id]?.h === layout.h ? current : { ...current, [id]: layout }));
  }, []);

  useEffect(() => {
    if (!target) {
      visible.set(0);
      placed.current = false;
      return;
    }
    if (!placed.current || reduceMotion) {
      top.set(target.y);
      height.set(target.h);
      visible.set(1);
      placed.current = true;
      return;
    }
    const distance = Math.abs(target.y - top.get());
    // Deslizamiento corto y sin rebote: la píldora se estira apenas y se asienta de una vez.
    const slide = { duration: 220, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };
    top.set(withTiming(target.y, slide));
    height.set(withTiming(target.h, slide));
    if (distance > 0) stretch.set(withSequence(withTiming(1 + Math.min(distance / 900, 0.07), { duration: 90 }), withTiming(1, { duration: 130 })));
  }, [target, reduceMotion, top, height, stretch, visible]);

  const pill = useAnimatedStyle(() => ({ opacity: visible.get(), height: height.get(), transform: [{ translateY: top.get() }, { scaleY: stretch.get() }, { scaleX: 1 - (stretch.get() - 1) * 0.3 }] }));

  return (
    <NavLayoutContext value={report}>
      <View style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {highlightList && target && (
          <Animated.View nativeID="admin-nav-incidents-highlight" entering={reduceMotion ? undefined : incidentsHighlightEntrance} pointerEvents="none" aria-hidden style={[selection, { top: target.y, bottom: 0 }]} />
        )}
        {!highlightList && active && (
          <Animated.View nativeID="admin-nav-pill" pointerEvents="none" aria-hidden style={[selection, { top: 0 }, pill]} />
        )}
        <View accessibilityRole="tablist" accessibilityLabel="Navegación del operador" style={{ gap: 4 }}>
          {children}
        </View>
        {recent}
      </View>
    </NavLayoutContext>
  );
}

function initials(name: string | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? 'A') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function SidebarHeader({ compact, dismissTo }: { compact: boolean; dismissTo: boolean }) {
  const theme = useAdminTheme();
  const { user } = useAuth();
  return (
    <View style={{ gap: compact ? 8 : 14, marginBottom: compact ? 10 : 18 }}>
      <View style={{ paddingHorizontal: 6, paddingTop: 6, alignItems: compact ? 'center' : 'flex-start' }}>
        <Text numberOfLines={1} accessibilityLabel="UrbanPulse" style={{ color: theme.text, fontSize: compact ? 16 : 20, fontWeight: '800', letterSpacing: -0.6 }}>{compact ? 'UP' : 'UrbanPulse'}</Text>
        {!compact && <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.4 }}>GESTIÓN MUNICIPAL</Text>}
      </View>
      <View nativeID={compact ? undefined : 'admin-user-card'} style={compact ? undefined : { padding: 12, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, borderColor: theme.border, gap: 8 }}>
        <SidebarLink href="/operator/profile" dismissTo={dismissTo}>
          <SidebarLinkSurface nativeID="admin-user-link" accessibilityRole="link" accessibilityLabel="Abrir perfil" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: compact ? 'center' : 'flex-start', gap: 11, minHeight: 44 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: theme.background, fontSize: 14, fontWeight: '800', letterSpacing: 0.4 }}>{initials(user?.name)}</Text>
            </View>
            {!compact && <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontSize: 15, fontWeight: '700' }}>{user?.name ?? 'Operador'}</Text>
              <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 12 }}>Operador municipal</Text>
            </View>}
          </SidebarLinkSurface>
        </SidebarLink>
      </View>
    </View>
  );
}

function RecentIncidents({ inDetail }: { inDetail: boolean }) {
  const theme = useAdminTheme();
  const { revision } = useAdminIncidents();
  const { state, retry, loadMore } = useIncidents({}, true, revision);
  const page = state.status === 'success' ? state.data : null;
  const [atEnd, setAtEnd] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listMetrics = useRef({ offset: 0, content: 0, viewport: 0 });
  const [listSize, setListSize] = useState({ content: 0, viewport: 0, items: 0 });

  useEffect(() => () => {
    if (scrollTimer.current) clearTimeout(scrollTimer.current);
  }, []);

  const updateEnd = useCallback(() => {
    const { content, offset, viewport } = listMetrics.current;
    setAtEnd(viewport > 0 && content >= viewport - 30 && content - viewport - offset <= 2);
  }, []);

  useEffect(() => {
    if (page?.nextPageToken && !page.loadingMore && !page.moreError && listSize.viewport > 0
      && listSize.content > 0 && listSize.content <= listSize.viewport
      && listSize.items === page.items.length) {
      void loadMore();
    }
  }, [page, listSize, loadMore]);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    listMetrics.current = { offset: contentOffset.y, content: contentSize.height, viewport: layoutMeasurement.height };
    updateEnd();
    if (process.env.EXPO_OS === 'web') {
      setScrolling(true);
      if (scrollTimer.current) clearTimeout(scrollTimer.current);
      scrollTimer.current = setTimeout(() => setScrolling(false), 600);
    }
  }, [updateEnd]);

  return (
    <View nativeID="admin-recent-incidents" accessibilityLabel="Incidencias recientes" style={{ flex: 1, minHeight: 0, paddingTop: 8, paddingHorizontal: 4, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden' }}>
      <FlatList
        nativeID={scrolling ? 'admin-recent-incidents-scroll-active' : 'admin-recent-incidents-scroll'}
        data={page?.items ?? []}
        keyExtractor={(incident) => incident.id}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 2 }}
        onScroll={handleScroll}
        onLayout={(event) => {
          const viewport = event.nativeEvent.layout.height;
          listMetrics.current.viewport = viewport;
          setListSize((current) => current.viewport === viewport ? current : { ...current, viewport });
          updateEnd();
        }}
        onContentSizeChange={(_width, content) => {
          listMetrics.current.content = content;
          setListSize((current) => ({ ...current, content, items: page?.items.length ?? 0 }));
          updateEnd();
        }}
        scrollEventThrottle={32}
        onEndReachedThreshold={0.45}
        onEndReached={() => {
          if (page?.nextPageToken && !page.loadingMore && !page.moreError) void loadMore();
        }}
        ListEmptyComponent={
          <View>
            {state.status === 'loading' && <Text style={{ color: theme.muted, fontSize: 13, paddingHorizontal: 6 }}>Cargando incidencias…</Text>}
            {state.status === 'error' && (
              <View style={{ paddingHorizontal: 6 }}>
                <Text accessibilityRole="alert" style={{ color: theme.muted }}>No se han podido cargar.</Text>
                <GlassAction accessibilityRole="button" onPress={retry} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: theme.accent, fontWeight: '700' }}>Reintentar</Text></GlassAction>
              </View>
            )}
            {state.status === 'success' && <Text style={{ color: theme.muted, paddingHorizontal: 6 }}>Aún no hay incidencias.</Text>}
          </View>
        }
        ListFooterComponent={page?.loadingMore || page?.moreError ? (
          <View style={{ paddingHorizontal: 6 }}>
            {page.moreError ? <>
              <Text accessibilityRole="alert" style={{ color: theme.muted }}>{page.moreError}</Text>
              <GlassAction accessibilityRole="button" onPress={loadMore} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Text style={{ color: theme.accent }}>Reintentar</Text>
              </GlassAction>
            </> : <ActivityIndicator accessibilityLabel="Cargando más incidencias" color={theme.accent} />}
          </View>
        ) : null}
        renderItem={({ item: incident, index }) => {
          const title = incident.title?.trim() || 'Incidencia sin título';
          const lastIncident = index === (page?.items.length ?? 0) - 1 && !page?.nextPageToken;
          const row = (
            <SidebarLink href={`/operator/incident/${incident.id}`} replace={inDetail}>
              <SidebarLinkSurface nativeID={`admin-sidebar-incident-${incident.id}`} accessibilityRole="link" accessibilityLabel={`${title}, ${incidentStatus(incident.status)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingTop: 9, paddingBottom: lastIncident ? 2 : 9, paddingHorizontal: 8, borderRadius: 11, borderCurve: 'continuous' }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: theme[incidentStatusTone(incident.status)] }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>{title}</Text>
                  <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 11 }}>{incidentStatus(incident.status)} · {relativeTime(incident.registeredAt)}</Text>
                </View>
              </SidebarLinkSurface>
            </SidebarLink>
          );
          return index < 5 ? <Reveal index={index + 3} distance={8}>{row}</Reveal> : row;
        }}
      />
      {atEnd && !page?.nextPageToken && !page?.loadingMore && !page?.moreError && (
        <View nativeID="admin-recent-incidents-end-fade" pointerEvents="none" aria-hidden style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 30 }} />
      )}
    </View>
  );
}

const items = [['home', 'Inicio', '/operator'], ['explore', 'Mapa', '/operator/map'], ['incidents', 'Incidencias', '/operator/incidents']] as const;

export function AdminWorkspace({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const dark = useColorScheme() === 'dark';
  const [darkCanvas, setDarkCanvas] = useState<DarkCanvas>('black');
  const canvas = adminCanvasColors(dark, darkCanvas);
  const { from } = useGlobalSearchParams<{ from?: string }>();
  const { width: windowWidth } = useWindowDimensions();
  const inDetail = pathname.startsWith('/operator/incident/');
  const compact = inDetail && detailSidebarInset(windowWidth) === ADMIN_COMPACT_SIDEBAR_INSET;
  const activePath = inDetail ? (from === 'map' ? '/operator/map' : '/operator/incidents') : pathname;
  const active = items.find(([, , href]) => href === activePath)?.[0];
  const reduceMotion = useReducedMotion();
  const exitGuard = useRef<OperatorExitGuard | null>(null);
  const width = useSharedValue(compact ? COMPACT_SIDEBAR_WIDTH : SIDEBAR_WIDTH);

  useEffect(() => {
    const target = compact ? COMPACT_SIDEBAR_WIDTH : SIDEBAR_WIDTH;
    width.set(reduceMotion ? target : withTiming(target, { duration: 300, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }));
  }, [compact, reduceMotion, width]);

  const rail = useAnimatedStyle(() => ({ width: width.get() }));

  return (
    <AdminIncidentsProvider>
      <OperatorExitGuardContext value={exitGuard}>
        <AdminCanvasThemeContext value={{ darkCanvas, setDarkCanvas }}>
          <View nativeID="admin-canvas" style={{ flex: 1, backgroundColor: canvas.background }}>
            <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%">
                <Defs>
                  <Pattern id="admin-canvas-grid" width={GRID_CELL_SIZE} height={GRID_CELL_SIZE} patternUnits="userSpaceOnUse">
                    <Path d={`M0 .5H${GRID_CELL_SIZE}M.5 0V${GRID_CELL_SIZE}`} stroke={canvas.grid} strokeWidth={1} />
                  </Pattern>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#admin-canvas-grid)" />
              </Svg>
            </View>
            {children}
            <Animated.View style={[{ position: 'absolute', left: SIDEBAR_MARGIN, top: SIDEBAR_MARGIN, bottom: SIDEBAR_MARGIN, zIndex: 8 }, rail]}>
              <GlassPanel nativeID={compact ? 'admin-tab-rail' : 'admin-tab-list'} tone={dark ? 'dark' : 'light'} radius={24} style={{ flex: 1, minHeight: 0 }}>
                <View style={{ flex: 1, minHeight: 0, overflow: 'hidden', borderRadius: 24, padding: compact ? 8 : 18 }}>
                  <SidebarHeader compact={compact} dismissTo={inDetail} />
                  <NavGroup active={active} recent={compact ? undefined : <RecentIncidents inDetail={inDetail} />}>
                    {items.map(([icon, label, href]) => <NavItem key={icon} icon={icon} label={label} href={href} isFocused={icon === active} compact={compact} dismissTo={inDetail} />)}
                  </NavGroup>
                  <AdminLogoutButton placement="sidebar" compact={compact} />
                </View>
              </GlassPanel>
            </Animated.View>
          </View>
        </AdminCanvasThemeContext>
      </OperatorExitGuardContext>
    </AdminIncidentsProvider>
  );
}

export default function AdminShell() {
  // El mapa ocupa toda la pantalla y la barra lateral flota sobre él.
  const pathname = usePathname();
  const fullBleed = pathname === '/operator/map';
  const activeTab = items.some(([, , href]) => href === pathname) || pathname === '/operator/profile' ? pathname : null;
  const lastTab = useRef(activeTab);
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (!activeTab || activeTab === lastTab.current) return;
    lastTab.current = activeTab;
    opacity.set(reduceMotion ? 1 : withSequence(withTiming(0.84, { duration: 0 }), withTiming(1, { duration: 180 })));
  }, [activeTab, opacity, reduceMotion]);

  const transition = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Tabs>
      <Animated.View style={[{ flex: 1, minWidth: 0, marginLeft: fullBleed ? 0 : ADMIN_SIDEBAR_INSET }, transition]}>
        <TabSlot style={{ flex: 1, backgroundColor: 'transparent' }} />
      </Animated.View>
      <TabList style={{ display: 'none' }}>
        {items.map(([icon, , href]) => <TabTrigger key={icon} name={icon} href={href} />)}
        <TabTrigger name="profile" href="/operator/profile" />
      </TabList>
    </Tabs>
  );
}
