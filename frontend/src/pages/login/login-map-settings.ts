import { MALAGA_MAP_ZOOM } from "@/pages/explore/map-types";

export const LOGIN_MAP_START_ZOOM = MALAGA_MAP_ZOOM - 3.6;
export const LOGIN_MAP_MAX_ZOOM = 17;
export const LOGIN_MAP_CLOSE_ZOOM = LOGIN_MAP_MAX_ZOOM - 0.5;
export const LOGIN_MAP_FADE_DURATION = 1600;
export const LOGIN_MAP_INTRO_DURATION = 3800;
export const LOGIN_MAP_SLOW_MS_PER_LEVEL = 24_000;
export const LOGIN_MAP_SLOW_DURATION =
  (LOGIN_MAP_CLOSE_ZOOM - MALAGA_MAP_ZOOM) * LOGIN_MAP_SLOW_MS_PER_LEVEL;
export const CENTERED_MAP_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

export function portraitMapPadding(height: number, formTop: number, safeTop = 0) {
  const top = Math.min(safeTop, Math.max(0, height - 1));
  const visibleBottom = Math.min(height, Math.max(top + 1, formTop));
  return { top, bottom: height - visibleBottom, left: 0, right: 0 };
}
