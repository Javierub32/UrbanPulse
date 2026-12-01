import { createContext } from 'react';
import { useColorScheme } from '@/hooks/use-color-scheme';

export const darkCanvasOptions = [
  { value: 'black', label: 'Negro', background: '#1A1F25', grid: '#343B43' },
  { value: 'charcoal', label: 'Gris oscuro', background: '#242A31', grid: '#414952' },
] as const;

export type DarkCanvas = (typeof darkCanvasOptions)[number]['value'];

export const AdminCanvasThemeContext = createContext<{
  darkCanvas: DarkCanvas;
  setDarkCanvas: (value: DarkCanvas) => void;
} | null>(null);

export function adminCanvasColors(dark: boolean, variant: DarkCanvas) {
  if (!dark) return { background: '#FFFFFF', grid: 'rgba(120, 125, 130, 0.07)' };
  return variant === 'black' ? darkCanvasOptions[0] : darkCanvasOptions[1];
}

const palette = {
  light: {
    background: '#EDF3F2',
    surface: '#FFFFFF',
    cardGlass: 'rgba(36, 41, 48, 0.035)',
    cardEdge: 'rgba(36, 41, 48, 0.08)',
    glass: 'rgba(255, 255, 255, 0.72)',
    glassBorder: 'rgba(255, 255, 255, 0.88)',
    detailGlass: 'rgba(242, 244, 246, 0.51)',
    detailGlassBorder: 'rgba(75, 87, 103, 0.10)',
    text: '#142B30',
    muted: '#52686D',
    border: '#DCE7E5',
    track: 'rgba(20, 43, 48, 0.08)',
    accent: '#126F68',
    accentSoft: '#DDF0EA',
    danger: '#B63A3D',
    warning: '#A6650B',
    success: '#1A8062',
  },
  dark: {
    background: '#1B2026',
    surface: '#2B323A',
    cardGlass: 'rgba(255, 255, 255, 0.045)',
    cardEdge: 'rgba(255, 255, 255, 0.12)',
    glass: 'rgba(48, 55, 63, 0.76)',
    glassBorder: 'rgba(225, 232, 240, 0.18)',
    detailGlass: 'rgba(43, 48, 54, 0.52)',
    detailGlassBorder: 'rgba(255, 255, 255, 0.14)',
    text: '#F3F8F7',
    muted: '#B4C7C7',
    border: '#454E59',
    track: 'rgba(255, 255, 255, 0.10)',
    accent: '#83D9C2',
    accentSoft: '#24443F',
    danger: '#FF8589',
    warning: '#E9B55D',
    success: '#75D4A9',
  },
} as const;

export function useAdminTheme() {
  return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
