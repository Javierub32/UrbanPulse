import { useColorScheme as useNativeColorScheme } from 'react-native';

export type ThemePreference = 'system' | 'light' | 'dark';
export function useColorScheme() { return useNativeColorScheme(); }
export function useThemePreference(): ThemePreference { return 'system'; }
export function setThemePreference(_value: ThemePreference) {}
