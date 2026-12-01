import { useRef, useState } from "react";
import { Link, useLocalSearchParams, usePathname } from "expo-router";
import { StyleSheet, View, type TextInput } from "react-native";
import {
  AuthButton,
  AuthError,
  AuthField,
} from "@/components/auth-form";
import { ThemedText } from "@/components/themed-text";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/services/api-client";
import { useTheme } from "@/hooks/use-theme";
import { Spacing } from "@/constants/theme";
import { useAuthSceneNavigation } from "./auth-navigation";
import { RegisterForm } from "./register-form";

export default function AuthFormScreen() {
  const pathname = usePathname();
  return pathname === "/register" ? <RegisterForm /> : <LoginForm />;
}

function LoginForm() {
  const { email: initialEmail, registered } = useLocalSearchParams<{
    email?: string;
    registered?: string;
  }>();
  const [email, setEmail] = useState(initialEmail ?? "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const { signIn } = useAuth();
  const colors = useTheme();
  const scene = useAuthSceneNavigation();
  const portrait = scene.layout === "portrait";
  const passwordInput = useRef<TextInput>(null);

  async function handleLogin() {
    if (loading) return;
    setError("");
    setFields({});
    if (!email.trim() || !password.trim()) {
      setFields({
        ...(!email.trim() && { email: "Escribe tu correo." }),
        ...(!password.trim() && { password: "Escribe tu contraseña." }),
      });
      return;
    }
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "No se ha podido iniciar sesión.",
      );
      if (error instanceof ApiError) setFields(error.fields);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <View style={styles.glassIntro}>
        <ThemedText
          type="subtitle"
          style={[styles.glassTitle, portrait && styles.portraitTitle]}
        >
          Bienvenido a UrbanPulse
        </ThemedText>
        <ThemedText
          themeColor="textSecondary"
          style={[styles.glassDescription, portrait && styles.portraitDescription]}
        >
          {portrait ? "Comunica y sigue incidencias." : "Accede para comunicar y seguir las incidencias de tu ciudad."}
        </ThemedText>
      </View>
      {registered === "1" && (
        <ThemedText selectable style={[{ color: colors.accent }, styles.centered]}>
          Tu cuenta ya está creada. Ahora puedes iniciar sesión.
        </ThemedText>
      )}
      <AuthField
        glass
        label="Correo electrónico"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        autoCorrect={false}
        editable={!loading}
        error={fields.email}
        returnKeyType="next"
        submitBehavior={portrait ? "submit" : undefined}
        onSubmitEditing={() => passwordInput.current?.focus()}
      />
      <AuthField
        ref={passwordInput}
        glass
        label="Contraseña"
        password
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
        editable={!loading}
        error={fields.password}
        returnKeyType="go"
        onSubmitEditing={() => void handleLogin()}
      />
      {!!error && <AuthError message={error} />}
      <AuthButton
        glass
        title="Iniciar sesión"
        loading={loading}
        onPress={() => void handleLogin()}
      />
      <View style={portrait ? styles.portraitFooter : styles.glassFooter}>
        <ThemedText themeColor="textSecondary" style={[styles.centered, portrait && styles.portraitFooterText]}>
          {portrait ? "¿Sin cuenta?" : "¿Todavía no tienes cuenta?"}
        </ThemedText>
        <Link
          href="/(auth)/register"
          onPress={(event) => {
            event.preventDefault();
            scene.navigate("register");
          }}
          style={[{ color: colors.accent }, styles.glassLink, portrait && styles.portraitFooterText]}
        >
          Crear una cuenta
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  centered: { textAlign: "center" },
  glassIntro: { gap: Spacing.two },
  glassTitle: {
    fontSize: 36,
    lineHeight: 42,
    fontWeight: "800",
    letterSpacing: -1.08,
    textAlign: "center",
  },
  glassDescription: { fontSize: 18, lineHeight: 25, textAlign: "center" },
  portraitTitle: { fontSize: 28, lineHeight: 34, letterSpacing: -0.84 },
  portraitDescription: { fontSize: 14, lineHeight: 20 },
  glassFooter: {
    alignItems: "center",
    gap: Spacing.one,
  },
  glassLink: { fontSize: 16, lineHeight: 24, fontWeight: "600", textAlign: "center" },
  portraitFooter: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: Spacing.two },
  portraitFooterText: { fontSize: 14, lineHeight: 22 },
});
