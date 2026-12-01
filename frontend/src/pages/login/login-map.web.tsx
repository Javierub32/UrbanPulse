import { Map as MapLibreMap, type MapLibreEvent } from "maplibre-gl";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { AUTH_GLASS_FORM_ID } from "@/components/auth-form";
import { ProgressiveMapBlur } from "@/pages/explore/components/map-top-fade.web";
import { useIncidentMapStyle } from "@/pages/explore/map-style";
import {
  MALAGA_MAP_CENTER,
  MALAGA_MAP_ZOOM,
  MAP_EDGE_TRANSITION_HEIGHT,
} from "@/pages/explore/map-types";
import { LoginMapAlerts } from "./login-map-alerts.web";
import type { AuthLayoutMode } from "./auth-navigation";
import {
  CENTERED_MAP_PADDING,
  LOGIN_MAP_START_ZOOM as START_ZOOM,
  LOGIN_MAP_MAX_ZOOM as MAX_LOGIN_ZOOM,
  LOGIN_MAP_CLOSE_ZOOM as CLOSE_ZOOM,
  LOGIN_MAP_FADE_DURATION as MAP_FADE_DURATION,
  LOGIN_MAP_INTRO_DURATION as INTRO_DURATION,
  LOGIN_MAP_SLOW_MS_PER_LEVEL as SLOW_ZOOM_MS_PER_LEVEL,
  LOGIN_MAP_SLOW_DURATION as SLOW_ZOOM_DURATION,
  portraitMapPadding,
} from "./login-map-settings";

const REDUCED_MOTION_MEDIA = "(prefers-reduced-motion: reduce)";
const EDGE_SIDES = ["top", "right", "bottom", "left"] as const;
const SLOW_ENTRY_SLOPE = 0.9;
const INTRO_EXIT_SLOPE = SLOW_ENTRY_SLOPE * INTRO_DURATION /
  (SLOW_ZOOM_MS_PER_LEVEL * (MALAGA_MAP_ZOOM - START_ZOOM));
const LOGIN_CAMERA = { loginCamera: true };

// La entrada termina a la velocidad con la que empieza el primer tramo lento.
const easeIntro = (time: number) => time ** 2 * (3 - 2 * time + INTRO_EXIT_SLOPE * (time - 1));
// La velocidad y la aceleración se acercan a cero antes de invertir el zoom.
const easeZoomTurn = (time: number) => time ** 3 * (10 + time * (-15 + 6 * time));
const easeSlowEntry = (time: number) => easeZoomTurn(time) +
  SLOW_ENTRY_SLOPE * time * (1 - time) ** 3 * (1 + 3 * time);

function animateLoginCamera(
  map: MapLibreMap,
  motion: MediaQueryList,
  getPadding: () => ReturnType<typeof portraitMapPadding>,
  revealMap: () => void,
  observedForm?: HTMLElement | null,
) {
  let frame = 0;
  let resizeTimer: number | undefined;
  let targetZoom = MALAGA_MAP_ZOOM;
  let endsAt = 0;
  let easing = easeZoomTurn;
  let aligning = false;

  const continueZoom = () => {
    map.easeTo({
      zoom: targetZoom,
      duration: Math.max(0, endsAt - performance.now()),
      easing,
    }, LOGIN_CAMERA);
  };

  const nextZoom = () => {
    frame = window.requestAnimationFrame(() => {
      targetZoom = targetZoom === MALAGA_MAP_ZOOM ? CLOSE_ZOOM : MALAGA_MAP_ZOOM;
      endsAt = performance.now() + SLOW_ZOOM_DURATION;
      easing = easing === easeIntro ? easeSlowEntry : easeZoomTurn;
      continueZoom();
    });
  };

  const onMoveEnd = (event: MapLibreEvent & { loginCamera?: boolean }) => {
    if (event.loginCamera && !aligning && !motion.matches) nextZoom();
  };

  const alignCamera = () => {
    const padding = getPadding();
    const current = map.getPadding();
    if (padding.left === current.left && padding.top === current.top && padding.bottom === current.bottom) return;

    // El padding centra la cámara en el espacio libre junto al formulario.
    // Cambiarlo interrumpe easeTo. Reanudamos el mismo tramo cuando hay uno activo.
    const wasEasing = map.isEasing();
    aligning = true;
    map.setPadding(padding);
    aligning = false;
    if (wasEasing) continueZoom();
  };

  const onMotionChange = () => {
    window.cancelAnimationFrame(frame);
    targetZoom = MALAGA_MAP_ZOOM;
    easing = easeZoomTurn;
    if (motion.matches) {
      map.jumpTo({ zoom: MALAGA_MAP_ZOOM });
    } else {
      nextZoom();
    }
  };

  const onLoad = () => {
    revealMap();
    map.on("moveend", onMoveEnd);
    motion.addEventListener("change", onMotionChange);
    if (motion.matches) {
      map.jumpTo({ zoom: MALAGA_MAP_ZOOM });
    } else if (map.getZoom() === MALAGA_MAP_ZOOM) {
      nextZoom();
    } else {
      endsAt = performance.now() + INTRO_DURATION;
      easing = easeIntro;
      continueZoom();
    }
  };

  const observer = observedForm && typeof ResizeObserver !== "undefined"
    ? new ResizeObserver(() => {
      // Espera a que termine de cambiar la altura de la isla para conservar el zoom en curso.
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(alignCamera, 80);
    })
    : undefined;
  if (observedForm) observer?.observe(observedForm);
  alignCamera();
  map.on("resize", alignCamera);
  map.once("load", onLoad);
  return () => {
    observer?.disconnect();
    window.clearTimeout(resizeTimer);
    window.cancelAnimationFrame(frame);
    map.off("resize", alignCamera);
    map.off("load", onLoad);
    map.off("moveend", onMoveEnd);
    motion.removeEventListener("change", onMotionChange);
  };
}

export function LoginMap({
  layout,
  desktopLeftRatio,
  measurePortraitForm = false,
}: { layout: AuthLayoutMode; desktopLeftRatio: number; measurePortraitForm?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const mapStyle = useIncidentMapStyle();
  const [loadedMap, setLoadedMap] = useState<MapLibreMap>();
  const portrait = layout === "portrait";
  const measureForm = useRef(measurePortraitForm);
  const portraitAnchor = useRef(0.5);

  useLayoutEffect(() => {
    measureForm.current = measurePortraitForm;
  }, [measurePortraitForm]);

  useEffect(() => {
    const element = container.current;
    if (!element || !mapStyle) return;

    const motion = window.matchMedia(REDUCED_MOTION_MEDIA);
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: element,
        style: mapStyle,
        center: MALAGA_MAP_CENTER,
        zoom: motion.matches ? MALAGA_MAP_ZOOM : START_ZOOM,
        maxZoom: MAX_LOGIN_ZOOM,
        interactive: false,
        attributionControl: false,
        renderWorldCopies: false,
      });
    } catch {
      // El formulario sigue disponible si el navegador no puede inicializar WebGL.
      return;
    }

    map.getCanvasContainer().setAttribute("aria-hidden", "true");
    map.getCanvas().tabIndex = -1;

    const form = document.getElementById(AUTH_GLASS_FORM_ID);
    const stopAnimation = animateLoginCamera(map, motion, () => {
      const formRect = form?.getBoundingClientRect();
      if (layout === "centered") return CENTERED_MAP_PADDING;
      if (layout === "desktop") {
        return {
          left: formRect ? element.clientWidth * desktopLeftRatio + formRect.width : 0,
          top: 0, bottom: 0, right: 0,
        };
      }
      const viewport = element.getBoundingClientRect();
      if (measureForm.current && formRect && viewport.height > 0) {
        portraitAnchor.current = (formRect.top - viewport.top) / viewport.height;
      }
      const safeTop = Number.parseFloat(window.getComputedStyle(element).getPropertyValue("--login-safe-top")) || 0;
      return portraitMapPadding(viewport.height, viewport.height * portraitAnchor.current, safeTop);
    }, () => setLoadedMap(map), portrait ? form : undefined);
    return () => {
      stopAnimation();
      map.remove();
    };
  }, [mapStyle, desktopLeftRatio, layout, portrait]);

  return (
    <>
      <div
        className={loadedMap ? "login-map is-loaded" : "login-map"}
        style={{ "--map-fade-duration": `${MAP_FADE_DURATION}ms` } as CSSProperties}
      >
        <div ref={container} style={{ position: "absolute", inset: 0 }} />
        {loadedMap && <LoginMapAlerts map={loadedMap} />}
      </div>
      {EDGE_SIDES.map((edge) => (
        <ProgressiveMapBlur key={edge} edge={edge} size={portrait ? MAP_EDGE_TRANSITION_HEIGHT / 2 : MAP_EDGE_TRANSITION_HEIGHT} />
      ))}
    </>
  );
}
