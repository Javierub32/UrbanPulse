import { Slot, usePathname } from "expo-router";
import { AuthScene, useAuthLayout } from "@/pages/login/auth-scene";

export default function AuthLayout() {
  const layout = useAuthLayout();
  const pathname = usePathname();
  return (
    <AuthScene page={pathname === "/register" ? "register" : "login"} layout={layout}>
      <Slot />
    </AuthScene>
  );
}
