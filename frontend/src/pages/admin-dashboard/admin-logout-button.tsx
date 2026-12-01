import { use, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { GlassSurface } from '@/components/glass-surface';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';
import { OperatorExitGuardContext } from './operator-exit-guard';
import { useAdminTheme } from './theme';

export function AdminLogoutButton({ placement = 'profile', compact = false }: { placement?: 'profile' | 'sidebar'; compact?: boolean }) {
  const { signOut } = useAuth();
  const exitGuard = use(OperatorExitGuardContext);
  const theme = useAdminTheme();
  const colors = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sidebar = placement === 'sidebar';
  const glass = sidebar || Platform.OS === 'web';
  const foreground = glass ? colors.danger : theme.background;

  async function logout() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await signOut();
    } catch {
      setError('No se ha podido cerrar la sesión. Vuelve a intentarlo.');
    } finally {
      setBusy(false);
    }
  }

  function requestLogout() {
    const leave = () => void logout();
    if (!exitGuard?.current?.(leave)) leave();
  }

  return (
    <View style={{ flexShrink: 0, gap: 8, marginTop: sidebar ? 8 : 0 }}>
      {error ? <Text accessibilityRole="alert" accessibilityLabel={error} style={{ color: theme.danger, textAlign: compact ? 'center' : undefined, fontSize: compact ? 10 : undefined }}>{compact ? 'Error de cierre' : error}</Text> : null}
      <Pressable
        {...(Platform.OS === 'web' && { dataSet: { adminLogout: '' } })}
        accessibilityRole="button"
        accessibilityLabel="Cerrar sesión"
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={requestLogout}
        style={({ pressed }) => ({
          alignSelf: sidebar ? 'stretch' : 'flex-start',
          minHeight: 48,
          minWidth: sidebar ? undefined : 150,
          paddingHorizontal: compact ? 0 : sidebar ? 16 : 18,
          alignItems: 'center',
          justifyContent: sidebar && !compact ? 'flex-start' : 'center',
          flexDirection: 'row',
          gap: compact ? 0 : 14,
          borderRadius: 14,
          borderCurve: 'continuous',
          backgroundColor: glass ? 'transparent' : theme.accent,
          opacity: busy || pressed ? 0.7 : 1,
        })}
      >
        {glass && (
          <GlassSurface
            variant="clear"
            pointerEvents="none"
            aria-hidden
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: 14,
                borderWidth: 1,
                borderColor: Platform.OS === 'web' ? colors.glassEdge : `${colors.danger}33`,
                backgroundColor: `${colors.dangerSurface}${Platform.OS === 'web' ? '66' : '99'}`,
              },
            ]}
          />
        )}
        {sidebar && (
          <View aria-hidden style={styles.icon}>
            {busy ? <ActivityIndicator size="small" color={foreground} /> : (
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={foreground} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M12 7V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2M9 12h11m-4-4 4 4-4 4" />
              </Svg>
            )}
          </View>
        )}
        {!sidebar && busy && <ActivityIndicator size="small" color={foreground} />}
        {!compact && <Text numberOfLines={1} style={{ color: foreground, fontSize: sidebar ? 15 : 14, fontWeight: '600' }}>Cerrar sesión</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 22, height: 22, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
});
