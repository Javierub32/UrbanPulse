import { GlassAction } from '@/components/glass-action';
import type { PropsWithChildren, Ref } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { useState } from "react";
import Reanimated, { type LinearTransition } from "react-native-reanimated";
import { ThemedText } from "./themed-text";
import { useTheme } from "@/hooks/use-theme";
import { FormLayout, Spacing } from "@/constants/theme";
import { GlassSurface } from "./glass-surface";

export const AUTH_GLASS_FORM_ID = "auth-glass-form";

export function AuthScreen({
  children,
  glass = false,
  glassFormStyle,
  compactGlass,
}: PropsWithChildren<{
  glass?: boolean;
  glassFormStyle?: StyleProp<ViewStyle>;
  compactGlass?: {
    topInset: number;
    bottomInset: number;
    atBottom: boolean;
    onLayout?: ViewProps["onLayout"];
    layout?: LinearTransition;
  };
}>) {
  const colors = useTheme();
  const formStyle = [styles.form, styles.glassForm, {
    backgroundColor: colors.authGlass,
    borderColor: colors.glassEdge,
  }, compactGlass && styles.compactGlassForm, glassFormStyle];
  return (
    <ScrollView
      style={glass ? styles.glassScroll : { backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.screen,
        glass && styles.glassScreen,
        compactGlass && [styles.compactScreen, {
          justifyContent: compactGlass.atBottom ? "flex-end" : "center",
          paddingTop: compactGlass.topInset,
          paddingBottom: compactGlass.bottomInset,
        }],
      ]}
      contentInsetAdjustmentBehavior={compactGlass ? "never" : "automatic"}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      {glass && compactGlass?.layout ? (
        <Reanimated.View
          id={AUTH_GLASS_FORM_ID}
          layout={compactGlass.layout}
          onLayout={compactGlass.onLayout}
          style={[formStyle, styles.animatedGlassForm]}
        >
          <GlassSurface
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.compactGlassBackdrop, { backgroundColor: colors.glass }]}
          />
          {children}
        </Reanimated.View>
      ) : glass ? (
        <GlassSurface id={AUTH_GLASS_FORM_ID} onLayout={compactGlass?.onLayout} style={formStyle}>
          {children}
        </GlassSurface>
      ) : (
        <View style={styles.form}>{children}</View>
      )}
    </ScrollView>
  );
}

export function AuthField({
  label,
  error,
  password = false,
  glass = false,
  ref,
  ...props
}: TextInputProps & {
  label: string;
  error?: string;
  password?: boolean;
  glass?: boolean;
  ref?: Ref<TextInput>;
}) {
  const colors = useTheme();
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.error : glass && focused ? colors.accent : colors.border;
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold" style={glass ? styles.glassLabel : undefined}>{label}</ThemedText>
      <View
        className={glass && Platform.OS === "web" ? "auth-glass-field" : undefined}
        style={[
          styles.inputRow,
          {
            borderColor,
            backgroundColor: glass ? colors.glassSelected : colors.backgroundElement,
          },
          glass && focused && { boxShadow: `0 0 0 1px ${borderColor}` },
        ]}
      >
        <TextInput
          {...props}
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error}
          autoCapitalize={props.autoCapitalize ?? "none"}
          onFocus={glass ? (event) => {
            setFocused(true);
            props.onFocus?.(event);
          } : props.onFocus}
          onBlur={glass ? (event) => {
            setFocused(false);
            props.onBlur?.(event);
          } : props.onBlur}
          secureTextEntry={password && !visible}
          style={[styles.input, glass && styles.glassInput, { color: colors.text }]}
          placeholderTextColor={colors.textSecondary}
        />
        {password && (
          <GlassAction
            {...(glass && Platform.OS === "web" && { dataSet: { authGlassToggle: "" } })}
            onPress={() => setVisible(!visible)}
            accessibilityRole="button"
            accessibilityLabel={
              visible ? "Ocultar contraseña" : "Mostrar contraseña"
            }
            style={({ pressed }) => [
              styles.visibility,
              glass && [styles.glassVisibility, { backgroundColor: colors.filterGlass }],
              pressed && styles.pressed,
            ]}
          >
            <ThemedText type="small" style={[{ color: colors.accent }, glass && styles.glassVisibilityLabel]}>
              {visible ? "Ocultar" : "Mostrar"}
            </ThemedText>
          </GlassAction>
        )}
      </View>
      {!!error && <AuthError message={error} />}
    </View>
  );
}

export function AuthError({ message }: { message: string }) {
  const colors = useTheme();
  return (
    <ThemedText
      selectable
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      type="small"
      style={{ color: colors.error }}
    >
      {message}
    </ThemedText>
  );
}

export function AuthButton({
  title,
  onPress,
  loading = false,
  glass = true,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  glass?: boolean;
}) {
  const colors = useTheme();
  const foreground = glass ? colors.accentContrast : colors.accentText;
  const interactiveTint = glass && Platform.OS === "web" ? colors.filterGlassActive : undefined;
  const button = (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: loading, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        glass && styles.glassButtonSize,
        { backgroundColor: interactiveTint ? "transparent" : glass ? colors.filterGlassActive : colors.accent },
        (pressed || loading) && styles.pressed,
      ]}
    >
      {loading && <ActivityIndicator color={foreground} />}
      <ThemedText style={[{ color: foreground }, glass && styles.glassButtonLabel]}>{title}</ThemedText>
    </Pressable>
  );
  return glass ? (
    <GlassSurface effect={interactiveTint ? { tint: interactiveTint, disabled: loading } : undefined} style={styles.glassButton}>
      {button}
    </GlassSurface>
  ) : button;
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: Spacing.four, justifyContent: "center" },
  glassScroll: { position: "relative", zIndex: 1, pointerEvents: "box-none" },
  glassScreen: { pointerEvents: "box-none" },
  compactScreen: { paddingHorizontal: Spacing.three },
  form: {
    width: "100%",
    maxWidth: FormLayout.maxWidth,
    alignSelf: "center",
    gap: Spacing.four,
  },
  glassForm: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    padding: Spacing.five,
    justifyContent: "center",
    borderRadius: 32,
    borderWidth: 1,
    borderCurve: "continuous",
    boxShadow: "0 24px 64px rgba(15, 56, 58, 0.16)",
  },
  compactGlassForm: { alignSelf: "center", maxWidth: FormLayout.maxWidth, padding: Spacing.three, borderRadius: 28 },
  animatedGlassForm: { overflow: "hidden", backgroundColor: "transparent" },
  compactGlassBackdrop: { borderRadius: 28 },
  field: { gap: Spacing.two },
  glassLabel: { fontSize: 16, lineHeight: 22, textAlign: "left" },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: FormLayout.radius,
    borderCurve: "continuous",
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: FormLayout.controlHeight,
    padding: Spacing.three,
    fontSize: 16,
  },
  glassInput: { minHeight: 54, fontSize: 18 },
  visibility: {
    minHeight: FormLayout.controlHeight,
    paddingHorizontal: Spacing.three,
    justifyContent: "center",
  },
  glassVisibility: {
    minHeight: 44,
    minWidth: 76,
    flexShrink: 0,
    alignItems: "center",
    marginRight: 5,
    borderRadius: FormLayout.radius,
  },
  glassVisibilityLabel: { fontSize: 15 },
  button: {
    minHeight: FormLayout.controlHeight,
    padding: Spacing.three,
    borderRadius: FormLayout.radius,
    borderCurve: "continuous",
    flexDirection: "row",
    gap: Spacing.two,
    alignItems: "center",
    justifyContent: "center",
  },
  glassButton: { alignSelf: "center", width: "100%", maxWidth: 320, borderRadius: FormLayout.radius },
  glassButtonSize: { minHeight: 56 },
  glassButtonLabel: { fontSize: 18, fontWeight: "600" },
  pressed: { opacity: 0.7 },
});
