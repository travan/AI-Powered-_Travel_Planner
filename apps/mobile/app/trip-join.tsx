import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { mobileTheme } from "../lib/theme";
import { workspaceRequest } from "../lib/trip-workspace";

export default function TripJoinScreen() {
  const router = useRouter();
  const { token: inviteToken } = useLocalSearchParams<{ token?: string }>();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof inviteToken === "string") setToken(inviteToken);
  }, [inviteToken]);

  async function join() {
    if (!token.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const member = await workspaceRequest<{ tripId: string }>("/api/trips/join/invite", "POST", {
        token: token.trim(),
      });
      if (!member.tripId) throw new Error("The invitation did not return a trip.");
      router.replace((`/trips/${encodeURIComponent(member.tripId)}/workspace`) as Href);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not join trip.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.heading}>Join a trip</Text>
      <Text style={styles.body}>Enter the invitation token shared by the trip host.</Text>
      <TextInput
        accessibilityLabel="Invite token"
        testID="mobile-join-token"
        value={token}
        onChangeText={setToken}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        placeholder="Invite token"
      />
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" testID="mobile-join-submit" disabled={busy || !token.trim()}
        onPress={() => void join()} style={[styles.button, (busy || !token.trim()) && styles.disabled]}>
        <Text style={styles.buttonText}>{busy ? "Joining…" : "Join trip"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20, gap: 12, backgroundColor: mobileTheme.colors.background },
  heading: { color: mobileTheme.colors.text, fontSize: 24, fontWeight: "700" },
  body: { color: mobileTheme.colors.textMuted, fontSize: 15 },
  input: { backgroundColor: "#fff", borderColor: "#cbd5e1", borderWidth: 1, borderRadius: 14, minHeight: 54, paddingHorizontal: 16 },
  button: { backgroundColor: "#285f9e", borderRadius: 14, minHeight: 54, paddingHorizontal: 16, alignItems: "center" },
  buttonText: { color: "#fff", fontWeight: "600" },
  disabled: { opacity: 0.5 },
  error: { color: "#b91c1c" },
});
