import { lazy, Suspense, useSyncExternalStore } from 'react';
import { View } from 'react-native';

import type { GlassSurfaceProps } from './glass-surface';
import { useTheme } from '@/hooks/use-theme';

const GlassLayer = lazy(() => import('./vendor/liquid-glass/glass-layer'));
const solidGlass = '(prefers-reduced-transparency: reduce), (forced-colors: active)';

function subscribeToGlassPreference(onChange: () => void) {
  const query = window.matchMedia(solidGlass);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function GlassActionEffect({ tint, surface, trigger }: { tint?: string; surface: string; trigger?: string }) {
  const useSolidGlass = useSyncExternalStore(
    subscribeToGlassPreference,
    () => window.matchMedia(solidGlass).matches,
    () => true,
  );

  return useSolidGlass ? null : (
    <Suspense fallback={null}>
      <GlassLayer
        key={tint ?? surface}
        material={tint ? 'tinted' : 'clear'}
        trigger={trigger}
        pull={false}
        tint={0.68}
        blur={5}
        optics={tint ? undefined : { tintColor: surface, refraction: 0.6, dispersion: 0 }}
      />
    </Suspense>
  );
}

export function GlassSurface({
  style, children, variant = 'frosted', effect, ...props
}: GlassSurfaceProps) {
  const theme = useTheme();
  // React Native Web turns dataSet into DOM data attributes.
  const actionHost = effect ? { dataSet: { glassHost: '' } } : undefined;

  return (
    <View
      {...props}
      {...actionHost}
      className={`glass-surface glass-surface--${variant}${effect?.tint ? ' glass-surface--action' : ''}`}
      style={[{ backgroundColor: effect?.tint ?? theme.glass }, style]}
    >
      {effect && !effect.disabled && <GlassActionEffect tint={effect.tint} trigger={effect.trigger} surface={theme.surface} />}
      {children}
    </View>
  );
}
