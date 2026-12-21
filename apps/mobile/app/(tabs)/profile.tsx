import { View, Text, StyleSheet, TouchableOpacity, Alert, Image, ActivityIndicator, ScrollView } from "react-native";
import { Ionicons } from "../../components/Ionicons";
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  AUTH_CONFIG_ERROR,
  AUTH_PROVIDER,
  isAuthConfigured,
  getAuthUser,
  onAuthStateChange,
  signOut,
  supportsGoogleAuth,
} from "../../lib/auth-provider";
import { signInWithGoogleOnMobile } from "../../lib/auth";
import { mobileTheme } from "../../lib/theme";

export default function ProfileScreen() {
  const router = useRouter();
  const [user, setUser] = useState<Awaited<ReturnType<typeof getAuthUser>>>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthConfigured) {
      setLoading(false);
      return;
    }

    let active = true;
    void getAuthUser().then((currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setLoading(false);
    }).catch(() => {
      if (active) setLoading(false);
    });

    const subscription = onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogleOnMobile();
    } catch (error) {
      Alert.alert("Sign in error", error instanceof Error ? error.message : "Please try again");
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      Alert.alert("Sign out error", error instanceof Error ? error.message : "Please try again");
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color={mobileTheme.colors.primaryStrong} />
      </View>
    );
  }

  if (!user) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <View style={styles.container}>
        <Text style={styles.eyebrow}>PROFILE</Text>
        <Ionicons name="person-circle-outline" size={72} color="#c9d3de" />
        <Text style={styles.title} testID="mobile-profile-state">
          {isAuthConfigured ? "Not signed in" : "Auth unavailable"}
        </Text>
        <Text style={styles.sub}>
          {isAuthConfigured
            ? AUTH_PROVIDER === "local"
              ? "Sign in with a local account to use trip planning."
              : "Sign in to save trips and sync across devices."
            : AUTH_CONFIG_ERROR}
        </Text>
        <TouchableOpacity
          style={[styles.btn, styles.primaryBtn]}
          onPress={() => router.push("/login")}
          disabled={!isAuthConfigured}
          activeOpacity={0.85}
        >
          <Text style={styles.btnText}>Sign in with email</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.btn, styles.secondaryBtn]}
          onPress={() => router.push("/signup")}
          disabled={!isAuthConfigured}
          activeOpacity={0.85}
        >
          <Text style={styles.secondaryBtnText}>Create account</Text>
        </TouchableOpacity>
        {supportsGoogleAuth && (
          <TouchableOpacity
            style={[styles.btn, styles.secondaryBtn]}
            onPress={handleSignIn}
            disabled={!isAuthConfigured}
            activeOpacity={0.85}
          >
            <Text style={styles.secondaryBtnText}>Continue with Google</Text>
          </TouchableOpacity>
        )}
        </View>
      </ScrollView>
    );
  }

  const avatarUrl = user.user_metadata?.["avatar_url"] as string | undefined;
  const displayName = (user.user_metadata?.["full_name"] as string | undefined)
    ?? user.email
    ?? "Traveler";

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.container}>
      <Text style={styles.eyebrow}>PROFILE</Text>
      {avatarUrl ? (
        <Image
          source={{ uri: avatarUrl }}
          style={{ width: 72, height: 72, borderRadius: 36 }}
        />
      ) : (
        <Ionicons name="person-circle" size={72} color={mobileTheme.colors.primaryStrong} />
      )}
      <Text style={styles.title} testID="mobile-profile-name">{displayName}</Text>
      {user.email && user.email !== displayName && (
        <Text style={styles.sub} testID="mobile-profile-email">{user.email}</Text>
      )}
      <TouchableOpacity
        style={[styles.btn, { backgroundColor: mobileTheme.colors.danger }]}
        onPress={handleSignOut}
        activeOpacity={0.85}
        testID="mobile-profile-signout"
      >
        <Text style={styles.btnText}>Sign out</Text>
      </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: mobileTheme.colors.background },
  content: { padding: 20, paddingBottom: 140 },
  container: {
    alignItems: "flex-start",
    padding: 24,
    gap: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: mobileTheme.colors.outline,
    backgroundColor: mobileTheme.colors.surface,
  },
  eyebrow: { fontSize: 12, fontWeight: "700", letterSpacing: 2, color: mobileTheme.colors.primary },
  title: { fontSize: 32, fontWeight: "800", letterSpacing: -1, color: mobileTheme.colors.text },
  sub: { fontSize: 15, lineHeight: 22, color: mobileTheme.colors.textMuted },
  btn: { marginTop: 8, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 999 },
  primaryBtn: { backgroundColor: mobileTheme.colors.primary },
  secondaryBtn: {
    backgroundColor: mobileTheme.colors.surface,
    borderColor: mobileTheme.colors.outline,
    borderWidth: 1,
  },
  btnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  secondaryBtnText: { color: mobileTheme.colors.text, fontSize: 15, fontWeight: "600" },
});
