import { Camera, Map as MapLibreMap, type CameraRef, type ViewPadding } from "@maplibre/maplibre-react-native";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren } from "react";
import { Animated, Dimensions, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import { Easing as LayoutEasing, LinearTransition, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AuthScreen } from "@/components/auth-form";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useIncidentMapStyle } from "@/pages/explore/map-style";
import { MALAGA_MAP_CENTER, MALAGA_MAP_ZOOM } from "@/pages/explore/map-types";
import {
  CENTERED_MAP_PADDING,
  LOGIN_MAP_CLOSE_ZOOM,
  LOGIN_MAP_FADE_DURATION,
  LOGIN_MAP_INTRO_DURATION,
  LOGIN_MAP_MAX_ZOOM,
  LOGIN_MAP_SLOW_DURATION,
  LOGIN_MAP_START_ZOOM,
  portraitMapPadding,
} from "./login-map-settings";
import { LoginMapCredits } from "./login-map-credits";
import {
  AUTH_FADE_DURATION,
  AUTH_RESIZE_DURATION,
  AuthSceneNavigation,
  navigateToAuthPage,
  type AuthDestination,
  type AuthLayoutMode,
  type AuthPage,
} from "./auth-navigation";

const ISLAND_TRANSITION = LinearTransition.duration(AUTH_RESIZE_DURATION).easing(LayoutEasing.inOut(LayoutEasing.quad));

function subscribeToScreen(onChange: () => void) {
  const subscription = Dimensions.addEventListener("change", onChange);
  return () => subscription.remove();
}

export function useAuthLayout(): AuthLayoutMode {
  return useSyncExternalStore(subscribeToScreen, () => {
    // La geometría física evita cambiar de composición cuando aparece el teclado.
    const { width, height } = Dimensions.get("screen");
    return width <= height * 0.9 ? "portrait" : "centered";
  });
}

function PortraitMap({ padding }: { padding: ViewPadding }) {
  const colors = useTheme();
  const mapStyle = useIncidentMapStyle();
  const reducedMotion = useReducedMotion();
  const camera = useRef<CameraRef>(null);
  const loaded = useRef(false);
  const nextZoom = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeZoom = useRef<{ target: number; endsAt: number } | undefined>(undefined);
  const [coverOpacity] = useState(() => new Animated.Value(1));

  useEffect(() => () => {
    clearTimeout(nextZoom.current);
    coverOpacity.stopAnimation();
  }, [coverOpacity]);

  useEffect(() => {
    if (!loaded.current) return;
    camera.current?.jumpTo({ center: MALAGA_MAP_CENTER });
    const active = activeZoom.current;
    if (active && active.endsAt > Date.now()) {
      camera.current?.easeTo({
        center: MALAGA_MAP_CENTER, zoom: active.target, duration: active.endsAt - Date.now(),
      });
    }
  }, [padding.bottom, padding.top]);

  function onMapLoaded() {
    if (loaded.current) return;
    loaded.current = true;
    if (reducedMotion) {
      coverOpacity.setValue(0);
      return;
    }

    Animated.timing(coverOpacity, {
      toValue: 0,
      duration: LOGIN_MAP_FADE_DURATION,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    }).start();

    function zoomTo(zoom: number, duration: number) {
      activeZoom.current = { target: zoom, endsAt: Date.now() + duration };
      camera.current?.easeTo({ center: MALAGA_MAP_CENTER, zoom, duration });
      const target = zoom === MALAGA_MAP_ZOOM ? LOGIN_MAP_CLOSE_ZOOM : MALAGA_MAP_ZOOM;
      nextZoom.current = setTimeout(() => zoomTo(target, LOGIN_MAP_SLOW_DURATION), duration);
    }

    zoomTo(MALAGA_MAP_ZOOM, LOGIN_MAP_INTRO_DURATION);
  }

  if (!mapStyle) return null;

  return (
    <>
      <MapLibreMap
        mapStyle={mapStyle}
        style={StyleSheet.absoluteFill}
        androidView="texture"
        contentInset={padding}
        dragPan={false}
        touchZoom={false}
        touchPitch={false}
        touchRotate={false}
        doubleTapZoom={false}
        doubleTapHoldZoom={false}
        attribution={false}
        onDidFinishLoadingMap={onMapLoaded}
      >
        <Camera
          ref={camera}
          initialViewState={{ center: MALAGA_MAP_CENTER, zoom: reducedMotion ? MALAGA_MAP_ZOOM : LOGIN_MAP_START_ZOOM }}
          maxZoom={LOGIN_MAP_MAX_ZOOM}
        />
      </MapLibreMap>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        backgroundColor: colors.softAccent, opacity: coverOpacity,
      }]} />
    </>
  );
}

export function AuthScene({ children, page, layout }: PropsWithChildren<{ page: AuthPage; layout: AuthLayoutMode }>) {
  const colors = useTheme();
  const focused = useIsFocused();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(height);
  const [formTop, setFormTop] = useState<number>();
  const [switching, setSwitching] = useState(false);
  const pending = useRef<AuthDestination | undefined>(undefined);
  const previousPage = useRef(page);
  const [opacity] = useState(() => new Animated.Value(1));
  const portrait = layout === "portrait";
  const padding = portrait
    ? portraitMapPadding(viewportHeight, formTop ?? viewportHeight / 2, insets.top)
    : CENTERED_MAP_PADDING;

  useEffect(() => () => opacity.stopAnimation(), [opacity]);
  useLayoutEffect(() => {
    if (previousPage.current === page) return;
    previousPage.current = page;
    if (reduceMotion) return;

    opacity.setValue(0);
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 1, duration: AUTH_FADE_DURATION, useNativeDriver: true }).start(({ finished }) => {
        if (!finished) return;
        pending.current = undefined;
        setSwitching(false);
      });
    }, AUTH_RESIZE_DURATION);
    return () => clearTimeout(timer);
  }, [opacity, page, reduceMotion]);

  function navigate(nextPage: AuthPage, registeredEmail?: string) {
    if (pending.current || nextPage === page) return;
    const target = { page: nextPage, registeredEmail };
    if (reduceMotion) {
      navigateToAuthPage(router, target);
      return;
    }
    pending.current = target;
    setSwitching(true);
    Animated.timing(opacity, { toValue: 0, duration: AUTH_FADE_DURATION, useNativeDriver: true }).start(({ finished }) => {
      if (finished && pending.current === target) navigateToAuthPage(router, target);
    });
  }

  return (
    <View
      style={[styles.screen, { backgroundColor: colors.softAccent }]}
      onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
    >
      {focused && <PortraitMap padding={padding} />}
      <AuthScreen
        glass
        compactGlass={{
          atBottom: portrait,
          topInset: insets.top + Spacing.three,
          bottomInset: insets.bottom + (portrait && page === "register" ? Spacing.five : Spacing.four),
          onLayout: (event) => {
            if (portrait && page === "login" && !switching) setFormTop(event.nativeEvent.layout.y);
          },
          layout: ISLAND_TRANSITION,
        }}
      >
        <Animated.View
          style={[styles.controls, { opacity }]}
          pointerEvents={switching ? "none" : "auto"}
          accessibilityElementsHidden={switching}
          importantForAccessibility={switching ? "no-hide-descendants" : "auto"}
        >
          <AuthSceneNavigation.Provider value={{ layout, navigate }}>
            {children}
          </AuthSceneNavigation.Provider>
        </Animated.View>
      </AuthScreen>
      <LoginMapCredits bottom={insets.bottom + Spacing.one} centered />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  controls: { gap: Spacing.three },
});
