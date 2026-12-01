import { createContext, useContext } from "react";
import type { useRouter } from "expo-router";

export type AuthPage = "login" | "register";
export type AuthLayoutMode = "desktop" | "portrait" | "centered";
export type AuthDestination = { page: AuthPage; registeredEmail?: string };

export const AUTH_FADE_DURATION = 180;
export const AUTH_RESIZE_DURATION = 340;

export const AuthSceneNavigation = createContext<{
  layout: AuthLayoutMode;
  navigate: (page: AuthPage, registeredEmail?: string) => void;
} | undefined>(undefined);

export function useAuthSceneNavigation() {
  const scene = useContext(AuthSceneNavigation);
  if (!scene) throw new Error("El formulario de acceso requiere AuthScene.");
  return scene;
}

export function navigateToAuthPage(router: ReturnType<typeof useRouter>, target: AuthDestination) {
  if (target.page === "register") {
    router.navigate("/(auth)/register");
  } else {
    router.replace({
      pathname: "/(auth)/login",
      params: target.registeredEmail ? { registered: "1", email: target.registeredEmail } : {},
    });
  }
}
