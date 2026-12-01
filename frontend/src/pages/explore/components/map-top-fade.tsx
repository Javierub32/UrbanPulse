import type { PropsWithChildren } from 'react';
import { View } from 'react-native';

export function ProgressiveMapBlur({ edge, size }: { edge: 'top' | 'right' | 'bottom' | 'left'; size: number }) {
  const vertical = edge === 'top' || edge === 'bottom';
  return <View pointerEvents="none" aria-hidden style={{ position: 'absolute', [edge]: 0, ...(vertical ? { left: 0, right: 0, height: size } : { top: 0, bottom: 0, width: size }) }} />;
}

export function MapTopFade({ height, children }: PropsWithChildren<{ height: number; progressive?: boolean }>) {
  return <View pointerEvents="none" aria-hidden style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}>
    {children}
  </View>;
}
