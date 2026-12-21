import { Stack } from "expo-router";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { mobileTheme } from "../lib/theme";
import { AUTH_PROVIDER, handleAuthCallback, isAuthConfigured } from "../lib/auth-provider";
import { BrandHeader } from "../components/BrandHeader";

export default function RootLayout() {
  useEffect(() => {
    if (!isAuthConfigured || AUTH_PROVIDER === "local") return;

    const handleDeepLink = async (url: string | null) => {
      if (!url) return;
      if (url.includes("access_token") || url.includes("code=")) {
        await handleAuthCallback(url);
      }
    };

    Linking.getInitialURL().then(handleDeepLink);
    const subscription = Linking.addEventListener("url", ({ url }) => {
      handleDeepLink(url);
    });

    return () => subscription.remove();
  }, []);

  return (
    <>
      <Stack screenOptions={{
        headerStyle: { backgroundColor: mobileTheme.colors.surface },
        headerTintColor: mobileTheme.colors.primary,
        headerTitleStyle: { color: mobileTheme.colors.text, fontWeight: "700" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: mobileTheme.colors.background },
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="signup" options={{ headerShown: false }} />
        <Stack.Screen name="verify-email" options={{ headerShown: false }} />
        <Stack.Screen
          name="itinerary/[id]"
          options={{ header: () => <BrandHeader showBack /> }}
        />
        <Stack.Screen
          name="plan"
          options={{ header: () => <BrandHeader showBack />, presentation: "modal" }}
        />
        <Stack.Screen
          name="trips"
          options={{ header: () => <BrandHeader showBack /> }}
        />
        <Stack.Screen
          name="trips/[id]/workspace"
          options={{ headerShown: false }}
        />
      </Stack>
      <StatusBar style="auto" />
    </>
  );
}
