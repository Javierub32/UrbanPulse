import { useRouter } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PropsWithChildren } from "react";
import { useWindowDimensions } from "react-native";

import { AUTH_GLASS_FORM_ID, AuthScreen } from "@/components/auth-form";
import { FormLayout, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { LoginMap } from "./login-map.web";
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

const DESKTOP_MEDIA = "(min-width: 880px) and (min-aspect-ratio: 6/5) and (pointer: fine)";
const PORTRAIT_MEDIA = "(max-aspect-ratio: 9/10)";
const REDUCED_MOTION_MEDIA = "(prefers-reduced-motion: reduce)";
const LOGIN_LEFT_RATIO = 0.10;
const FORM_SLIDE_DURATION = 460;

function subscribeToAuthLayout(onChange: () => void) {
  const queries = [window.matchMedia(PORTRAIT_MEDIA), window.matchMedia(DESKTOP_MEDIA)];
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}

export function useAuthLayout() {
  return useSyncExternalStore<AuthLayoutMode>(
    subscribeToAuthLayout,
    () => {
      if (window.matchMedia(PORTRAIT_MEDIA).matches) return "portrait";
      if (window.matchMedia(DESKTOP_MEDIA).matches) return "desktop";
      return "centered";
    },
    () => "centered",
  );
}

export function AuthScene({ children, page, layout }: PropsWithChildren<{ page: AuthPage; layout: AuthLayoutMode }>) {
  const colors = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [destination, setDestination] = useState<AuthDestination>();
  const timer = useRef<number | undefined>(undefined);
  const sizeLock = useRef<Animation | undefined>(undefined);
  const controls = useRef<HTMLDivElement>(null);
  const previousPage = useRef(page);
  const previousBounds = useRef<DOMRectReadOnly | undefined>(undefined);
  const portrait = layout === "portrait";
  const desktop = layout === "desktop";
  const switching = destination !== undefined && destination.page !== page;
  const centered = (destination?.page ?? page) === "register";
  const availableWidth = Math.max(0, width - Spacing.four * 2);
  const formWidth = Math.min(FormLayout.maxWidth, availableWidth * 0.54);
  const formLeft = centered ? (width - formWidth) / 2 : width * LOGIN_LEFT_RATIO;

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    sizeLock.current?.cancel();
  }, []);
  useLayoutEffect(() => {
    const form = document.getElementById(AUTH_GLASS_FORM_ID);
    if (!form) return;
    const measure = () => { previousBounds.current = form.getBoundingClientRect(); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(form, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (previousPage.current === page) return;
    previousPage.current = page;
    window.clearTimeout(timer.current);
    timer.current = undefined;

    const form = document.getElementById(AUTH_GLASS_FORM_ID);
    const from = previousBounds.current;
    sizeLock.current?.cancel();
    sizeLock.current = undefined;
    const to = form?.getBoundingClientRect();
    const content = controls.current;
    const reveal = () => {
      content?.classList.remove("desktop-auth-resizing");
      setDestination(undefined);
    };

    if (!form || !from || !to || typeof form.animate !== "function" ||
      window.matchMedia(REDUCED_MOTION_MEDIA).matches ||
      (Math.abs(from.width - to.width) < 0.5 && Math.abs(from.height - to.height) < 0.5 &&
        Math.abs(from.left - to.left) < 0.5 && Math.abs(from.bottom - to.bottom) < 0.5)) {
      previousBounds.current = to;
      const frame = window.requestAnimationFrame(reveal);
      return () => window.cancelAnimationFrame(frame);
    }

    content?.classList.add("desktop-auth-resizing");
    // En vertical la isla crece desde abajo, así que se mide la traslación por el borde inferior.
    const x = portrait ? (from.left + from.width / 2) - (to.left + to.width / 2) : from.left - to.left;
    const y = portrait ? from.bottom - to.bottom : 0;
    const resize = form.animate([
      { width: `${from.width}px`, height: `${from.height}px`, transform: `translate(${x}px, ${y}px)` },
      { width: `${to.width}px`, height: `${to.height}px`, transform: "translate(0, 0)" },
    ], { duration: AUTH_RESIZE_DURATION, easing: "cubic-bezier(.4,0,.2,1)" });
    const finishResize = () => {
      previousBounds.current = form.getBoundingClientRect();
      reveal();
    };
    resize.addEventListener("finish", finishResize, { once: true });
    return () => {
      resize.removeEventListener("finish", finishResize);
      resize.cancel();
      content?.classList.remove("desktop-auth-resizing");
    };
  }, [page, portrait]);

  function finishNavigation(target: AuthDestination) {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const form = document.getElementById(AUTH_GLASS_FORM_ID);
    if (form) {
      const bounds = form.getBoundingClientRect();
      previousBounds.current = bounds;
      if (typeof form.animate === "function" && !window.matchMedia(REDUCED_MOTION_MEDIA).matches) {
        // Conserva el tamaño anterior mientras el navegador cambia el contenido del Slot.
        sizeLock.current = form.animate(
          { width: `${bounds.width}px`, height: `${bounds.height}px` },
          { duration: 0, fill: "both" },
        );
      }
    }
    navigateToAuthPage(router, target);
  }

  function navigateTo(nextPage: AuthPage, registeredEmail?: string) {
    if (destination !== undefined || nextPage === page) return;
    const target = { page: nextPage, registeredEmail };
    if (window.matchMedia(REDUCED_MOTION_MEDIA).matches) {
      finishNavigation(target);
      return;
    }
    setDestination(target);
    timer.current = window.setTimeout(
      () => finishNavigation(target),
      AUTH_FADE_DURATION + (desktop ? FORM_SLIDE_DURATION + 100 : 30),
    );
  }

  const sceneStyle = {
    backgroundColor: colors.softAccent,
    display: "flex",
    flex: 1,
    flexDirection: "column",
    minHeight: 0,
    position: "relative",
    "--auth-fade": `${AUTH_FADE_DURATION}ms`,
    "--auth-slide": `${FORM_SLIDE_DURATION}ms`,
  } as CSSProperties;

  return (
    <div
      className={portrait ? "portrait-login" : desktop && switching ? "desktop-auth-switching" : undefined}
      style={sceneStyle}
      onTransitionEnd={(event) => {
        if (destination && timer.current !== undefined &&
          event.propertyName === "margin-left" &&
          event.target instanceof HTMLElement && event.target.id === AUTH_GLASS_FORM_ID) {
          finishNavigation(destination);
        }
      }}
    >
      <LoginMap
        key={layout}
        layout={layout}
        desktopLeftRatio={LOGIN_LEFT_RATIO}
        measurePortraitForm={portrait && page === "login" && destination === undefined}
      />
      <AuthScreen
        glass
        compactGlass={portrait ? {
          atBottom: true,
          topInset: Spacing.three,
          bottomInset: page === "register" ? Spacing.five : Spacing.four,
        } : undefined}
        glassFormStyle={desktop
          ? { width: formWidth, marginLeft: formLeft - Spacing.four }
          : portrait ? undefined : { alignSelf: "center", maxWidth: FormLayout.maxWidth }}
      >
        <div
          ref={controls}
          className="auth-scene-controls"
          data-hidden={destination !== undefined}
          inert={destination !== undefined}
          style={page === "register" && !portrait ? { gap: Spacing.three } : undefined}
        >
          <AuthSceneNavigation.Provider value={{ layout, navigate: navigateTo }}>
            {children}
          </AuthSceneNavigation.Provider>
        </div>
      </AuthScreen>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: portrait ? "env(safe-area-inset-bottom, 0px)" : 0, zIndex: 2 }}>
        <LoginMapCredits bottom={Spacing.one} centered={portrait} />
      </div>
    </div>
  );
}
