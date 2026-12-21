import { useState } from "react";
import {
  Alert,
  ActivityIndicator,
  ImageBackground,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CoHorizonLogo } from "../brand/CoHorizonLogo";
import { Ionicons } from "../Ionicons";
import {
  AUTH_CONFIG_ERROR,
  isAuthConfigured,
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  supportsGoogleAuth,
} from "../../lib/auth-provider";
import { signInWithGoogleOnMobile } from "../../lib/auth";
import { mobileTheme } from "../../lib/theme";
import { getPendingSearchIntent } from "../../lib/pending-search-intent";
import { normalizeSupabaseAuthError } from "@travel/types";

/** Translate normalized auth error code → human-readable English message for mobile. */
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  email_exists: "This email is already registered. Try signing in instead.",
  invalid_email: "Please enter a valid email address.",
  invalid_credentials: "Email or password is incorrect.",
  weak_password: "Password must be at least 6 characters.",
  session_expired: "Your session expired. Please sign in again.",
  rate_limited: "Too many attempts. Please wait a moment and try again.",
  oauth_error: "Could not sign in with Google. Please try again.",
  config_missing: "Auth is not configured. Please contact support.",
  unknown: "Authentication failed. Please try again.",
};

function getMobileAuthErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.startsWith("Password recovery is not available")) {
    return error.message;
  }
  if (error && typeof error === "object" && ("message" in error || "code" in error || "status" in error)) {
    const normalized = normalizeSupabaseAuthError(error as { message?: string; code?: string; status?: number });
    return AUTH_ERROR_MESSAGES[normalized.code] ?? AUTH_ERROR_MESSAGES["unknown"] ?? "Authentication failed. Please try again.";
  }
  return AUTH_ERROR_MESSAGES["unknown"] ?? "Authentication failed. Please try again.";
}

type Mode = "login" | "signup";

type Props = {
  mode: Mode;
};

const AUTH_HERO_BACKGROUND =
  "https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=1800&q=80";

export function AuthMobileExperience({ mode }: Props) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ title: string; message: string; isError: boolean } | null>(null);

  const title = mode === "signup" ? "Create an account" : "Welcome back";
  const subtitle = mode === "signup"
    ? "Join CoHorizon to plan your next journey."
    : "Continue your journey planning.";

  const completeAuthFlow = async () => {
    const pending = await getPendingSearchIntent();
    if (pending) {
      router.replace("/trips?resume=1");
      return;
    }

    router.replace("/(tabs)");
  };

  const onSubmit = async () => {
    if (!isAuthConfigured) {
      Alert.alert("Configuration missing", AUTH_CONFIG_ERROR);
      return;
    }

    if (!email || !password || (mode === "signup" && !fullName.trim())) {
      Alert.alert("Missing information", "Please fill in all required fields.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "signup") {
        const signup = await signUpWithEmail({
          email,
          password,
          fullName: fullName.trim(),
        });

        if (signup.error) throw signup.error;
        if (signup.data.session) {
          await completeAuthFlow();
          return;
        }

        // Try immediate sign-in to support mock auth and environments without
        // mandatory email confirmation. If sign-in fails, keep the explicit
        // login step for providers that require confirmation.
        const signInAfterSignup = await signInWithEmail(email, password);

        if (!signInAfterSignup.error) {
          await completeAuthFlow();
          return;
        }

        router.replace({ pathname: "/verify-email", params: { email } });
      } else {
        const { error } = await signInWithEmail(email, password);

        if (error) throw error;
        await completeAuthFlow();
      }
    } catch (error) {
      Alert.alert("Auth error", getMobileAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const onForgotPassword = async () => {
    setResetFeedback(null);

    if (!isAuthConfigured) {
      setResetFeedback({ title: "Configuration missing", message: AUTH_CONFIG_ERROR, isError: true });
      return;
    }

    if (!email) {
      setResetFeedback({ title: "Missing email", message: "Enter your email first.", isError: true });
      return;
    }

    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setResetFeedback({
        title: "Reset sent",
        message: "If an account exists for this email, password reset instructions will be sent.",
        isError: false,
      });
    } catch (error) {
      setResetFeedback({ title: "Reset unavailable", message: getMobileAuthErrorMessage(error), isError: true });
    } finally {
      setSubmitting(false);
    }
  };

  const onGoogle = async () => {
    if (!isAuthConfigured) {
      Alert.alert("Configuration missing", AUTH_CONFIG_ERROR);
      return;
    }

    setSubmitting(true);
    try {
      await signInWithGoogleOnMobile();
      await completeAuthFlow();
    } catch (error) {
      Alert.alert("Google sign-in error", getMobileAuthErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
    <ImageBackground
      source={{ uri: AUTH_HERO_BACKGROUND }}
      resizeMode="cover"
      style={StyleSheet.absoluteFill}
      accessibilityIgnoresInvertColors
    />
    <View pointerEvents="none" style={styles.scrim} />
    <KeyboardAvoidingView
      style={styles.keyboardAvoiding}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.sheet}>
          <CoHorizonLogo />
          <View style={styles.tabs}>
            {(["login", "signup"] as const).map((tab) => (
              <Pressable key={tab} onPress={() => router.replace(tab === "login" ? "/login" : "/signup")}
                testID={mode !== tab ? `mobile-auth-toggle-${mode}` : undefined}
                accessibilityRole="button" accessibilityState={{ selected: mode === tab }}
                style={[styles.tab, mode === tab && styles.activeTab]}>
                <Text style={[styles.tabText, mode === tab && styles.activeTabText]}>{tab === "login" ? "Sign in" : "Sign up"}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          {supportsGoogleAuth && (
            <>
              <Pressable style={styles.googleButton} onPress={onGoogle} disabled={submitting} testID={`mobile-auth-google-${mode}`}>
                <Ionicons name="logo-google" size={20} color="#fff" />
                <Text style={styles.primaryText}>Continue with Google</Text>
              </Pressable>
              <View style={styles.dividerRow}>
                <View style={styles.divider} /><Text style={styles.dividerText}>OR EMAIL</Text><View style={styles.divider} />
              </View>
            </>
          )}

          {mode === "signup" && (
            <>
              <Text style={styles.label}>FULL NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="Elias Thorne"
                placeholderTextColor={mobileTheme.colors.textMuted}
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
                testID="mobile-auth-full-name"
              />
            </>
          )}

          <Text style={styles.label}>EMAIL ADDRESS</Text>
          <TextInput
            style={styles.input}
            placeholder="elias.thorne@horizon.com"
            placeholderTextColor={mobileTheme.colors.textMuted}
            value={email}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            testID="mobile-auth-email"
            onChangeText={(value) => {
              setEmail(value);
              setResetFeedback(null);
            }}
          />

          <Text style={styles.label}>PASSWORD</Text>
          <View style={styles.passwordInputWrap}>
            <TextInput
              style={[styles.input, styles.passwordInput]}
              placeholder="••••••••"
              placeholderTextColor={mobileTheme.colors.textMuted}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              testID="mobile-auth-password"
            />
            <Pressable
              style={styles.passwordVisibility}
              onPress={() => setShowPassword((visible) => !visible)}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? "Hide password" : "Show password"}
            >
              <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={mobileTheme.colors.textMuted} />
            </Pressable>
          </View>

          {mode === "login" && (
            <>
              <Pressable
                style={styles.forgotWrap}
                onPress={onForgotPassword}
                disabled={submitting}
                testID="mobile-auth-forgot-password"
              >
                <Text style={styles.forgot}>Forgot password?</Text>
              </Pressable>
              {resetFeedback && (
                <View
                  style={[styles.resetFeedback, resetFeedback.isError && styles.resetFeedbackError]}
                  accessibilityLiveRegion="polite"
                  testID="mobile-auth-reset-feedback"
                >
                  <Text style={styles.resetFeedbackTitle} testID="mobile-auth-reset-feedback-title">
                    {resetFeedback.title}
                  </Text>
                  <Text style={styles.resetFeedbackMessage} testID="mobile-auth-reset-feedback-message">
                    {resetFeedback.message}
                  </Text>
                </View>
              )}
            </>
          )}

          <Pressable style={styles.primaryButton} onPress={onSubmit} disabled={submitting} testID={`mobile-auth-submit-${mode}`}>
            {submitting ? (
              <ActivityIndicator color={mobileTheme.colors.onPrimary} />
            ) : (
              <Text style={styles.primaryText}>
                {mode === "signup" ? "Create Account" : "Sign In"}
              </Text>
            )}
          </Pressable>
          <View style={styles.footer}>
            {process.env.EXPO_PUBLIC_WEB_URL && (
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`${process.env.EXPO_PUBLIC_WEB_URL}/privacy`).catch(() => {})}
              >
                <Text style={styles.footerLink}>Privacy</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL("mailto:travan.it.96@gmail.com").catch(() => {})}
            >
              <Text style={styles.footerLink}>Support</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: mobileTheme.colors.surface, overflow: "hidden" },
  keyboardAvoiding: { flex: 1, backgroundColor: "transparent" },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0, 93, 144, 0.18)" },
  scroll: { flexGrow: 1, justifyContent: "center" },
  sheet: { width: "100%", maxWidth: 520, alignSelf: "center", padding: 24, paddingTop: 48, paddingBottom: 32, gap: 12, borderRadius: 16, backgroundColor: "rgba(253, 252, 252, 0.92)" },
  tabs: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: mobileTheme.colors.surfaceMuted, padding: 4, borderRadius: 999, marginTop: 18, marginBottom: 12 },
  tab: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 999 },
  activeTab: { backgroundColor: mobileTheme.colors.surface, shadowColor: "#005d90", shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  tabText: { fontSize: 14, fontWeight: "600", color: mobileTheme.colors.textMuted },
  activeTabText: { color: mobileTheme.colors.text },
  title: { color: mobileTheme.colors.text, fontSize: 32, lineHeight: 39, fontWeight: "800", letterSpacing: -0.8 },
  subtitle: { color: mobileTheme.colors.textMuted, fontSize: 16, marginBottom: 8 },
  label: { color: mobileTheme.colors.textMuted, fontSize: 12, fontWeight: "700", letterSpacing: 1.2, marginLeft: 4 },
  input: { backgroundColor: mobileTheme.colors.surfaceHigh, borderRadius: 12, paddingHorizontal: 16, minHeight: 54, fontSize: 16, color: mobileTheme.colors.text },
  passwordInputWrap: { position: "relative", justifyContent: "center" },
  passwordInput: { paddingRight: 54 },
  passwordVisibility: { position: "absolute", right: 16, minWidth: 30, minHeight: 44, alignItems: "center", justifyContent: "center" },
  forgotWrap: { alignItems: "flex-end" },
  forgot: { color: mobileTheme.colors.primary, fontSize: 14, fontWeight: "600" },
  resetFeedback: { borderRadius: 12, padding: 12, backgroundColor: "#e8f5ef" },
  resetFeedbackError: { backgroundColor: "#fff0ed" },
  resetFeedbackTitle: { color: mobileTheme.colors.text, fontSize: 14, fontWeight: "700" },
  resetFeedbackMessage: { color: mobileTheme.colors.textMuted, fontSize: 14, marginTop: 2 },
  primaryButton: { marginTop: 8, borderRadius: 999, minHeight: 54, alignItems: "center", justifyContent: "center", backgroundColor: mobileTheme.colors.text },
  googleButton: { borderRadius: 999, minHeight: 54, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", backgroundColor: mobileTheme.colors.primary },
  primaryText: { color: mobileTheme.colors.onPrimary, fontSize: 16, fontWeight: "700" },
  footer: { flexDirection: "row", justifyContent: "center", gap: 24, marginTop: 16, paddingTop: 10 },
  footerLink: { color: mobileTheme.colors.textMuted, fontSize: 12, fontWeight: "500" },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 6 },
  divider: { flex: 1, height: 1, backgroundColor: mobileTheme.colors.outline },
  dividerText: { color: mobileTheme.colors.textMuted, fontSize: 11, letterSpacing: 1.5, fontWeight: "700" },
});
