import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CoHorizonLogo } from "../components/brand/CoHorizonLogo";
import { Ionicons } from "../components/Ionicons";
import { resendSignupVerification, supportsEmailVerificationResend } from "../lib/auth-provider";
import { mobileTheme } from "../lib/theme";

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const email = typeof params.email === "string" && params.email.includes("@") ? params.email : "";
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    if (!supportsEmailVerificationResend) setFeedback(null);
  }, [email]);

  async function resend() {
    if (!email || loading) return;
    setLoading(true);
    setFeedback(null);
    try {
      await resendSignupVerification(email);
      setFeedback({ text: "Confirmation email sent. Check your inbox.", error: false });
    } catch {
      setFeedback({ text: "We could not resend the confirmation email. Try again or return to sign in.", error: true });
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="mail-unread-outline" size={34} color={mobileTheme.colors.primary} />
          </View>
          <CoHorizonLogo />
          <Text accessibilityRole="header" style={styles.title}>Verify your email</Text>
          <Text style={styles.body}>
            Open the confirmation link we sent to {email || "your email address"}. You can return here to send another email.
          </Text>
          {!!feedback && <Text accessibilityRole="alert" style={[styles.feedback, feedback.error && styles.error]}>{feedback.text}</Text>}
          {supportsEmailVerificationResend ? (
            <TouchableOpacity
              style={[styles.primaryButton, (loading || !email) && styles.disabled]}
              onPress={() => void resend()}
              disabled={loading || !email}
              accessibilityRole="button"
              testID="mobile-verify-resend"
            >
              {loading ? <ActivityIndicator color={mobileTheme.colors.onPrimary} /> : <Text style={styles.primaryText}>Resend confirmation email</Text>}
            </TouchableOpacity>
          ) : (
            <Text style={styles.providerNote}>Email confirmation cannot be resent with this demo auth provider.</Text>
          )}
          <TouchableOpacity onPress={() => router.replace("/login")} accessibilityRole="button" testID="mobile-verify-login">
            <Text style={styles.loginLink}>Back to sign in</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: mobileTheme.colors.background },
  content: { flexGrow: 1, justifyContent: "center", padding: 20 },
  card: { alignItems: "center", gap: 18, backgroundColor: mobileTheme.colors.surface, borderRadius: 28, borderWidth: 1, borderColor: mobileTheme.colors.outline, padding: 28 },
  iconCircle: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: "#e7f4ff" },
  title: { color: mobileTheme.colors.text, fontSize: 26, fontWeight: "800", textAlign: "center" },
  body: { color: mobileTheme.colors.textMuted, fontSize: 16, lineHeight: 24, textAlign: "center" },
  feedback: { width: "100%", padding: 12, borderRadius: 12, backgroundColor: "#e7f4ff", color: mobileTheme.colors.primary, textAlign: "center" },
  providerNote: { width: "100%", padding: 12, borderRadius: 12, backgroundColor: mobileTheme.colors.surfaceMuted, color: mobileTheme.colors.textMuted, textAlign: "center" },
  error: { backgroundColor: "#fff0ee", color: mobileTheme.colors.danger },
  primaryButton: { width: "100%", minHeight: 54, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: mobileTheme.colors.primary, paddingHorizontal: 16 },
  disabled: { opacity: 0.55 },
  primaryText: { color: mobileTheme.colors.onPrimary, fontSize: 16, fontWeight: "700" },
  loginLink: { color: mobileTheme.colors.primaryStrong, fontSize: 15, fontWeight: "700", padding: 8 },
});
