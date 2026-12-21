import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { Activity } from "@travel/types";
import { mobileTheme } from "../lib/theme";

function openWebLink(url?: string) {
  if (url && /^https:\/\//i.test(url)) void Linking.openURL(url).catch(() => {});
}

export function ItineraryActivityCard({ activity }: { activity: Activity }) {
  const [expanded, setExpanded] = useState(false);
  const amount = activity.price?.amount ?? activity.cost;
  const source = activity.evidence?.source === "catalog"
    ? activity.evidence.source_id?.startsWith("event:")
      ? "Catalog event · verify dates before visiting"
      : "Catalog place data"
    : activity.evidence?.source === "user" ? "Provided by you" : "AI suggestion · verify before visiting";
  const meta = [activity.kind ?? activity.category, activity.time, activity.duration].filter(Boolean).join(" · ");
  return (
    <View style={styles.card}>
      <Text style={styles.meta}>{meta}</Text>
      <Text style={styles.name}>{activity.name}</Text>
      {(activity.city || activity.address) && <Text style={styles.sub}>{[activity.city, activity.address].filter(Boolean).join(" · ")}</Text>}
      {amount != null && <Text style={styles.price}>{activity.price?.status === "user_confirmed" ? "" : "Estimate · "}{activity.price?.currency ?? activity.currency} {amount.toLocaleString()}</Text>}
      {!!activity.description && <Text style={styles.body}>{activity.description}</Text>}
      {!!activity.travel_minutes && <Text style={styles.sub}>Travel from previous stop · about {activity.travel_minutes} min</Text>}
      {!!activity.golden_moment && <Text style={styles.sub}>{activity.golden_moment.type.replace(/_/g, " ")} · {activity.golden_moment.best_time}</Text>}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={styles.action}>
        <Text style={styles.link}>{expanded ? "Hide details" : "View plan, source & alternatives"}</Text>
      </Pressable>
      {expanded && (
        <View style={styles.details}>
          <Text style={styles.sub}>{source}{activity.evidence?.verified_at ? ` · Updated ${activity.evidence.verified_at}` : ""}</Text>
          {!!activity.evidence?.url && <Pressable accessibilityRole="link" onPress={() => openWebLink(activity.evidence?.url)}><Text style={styles.link}>View source</Text></Pressable>}
          {!!activity.reason && <Text style={styles.body}>{activity.reason}</Text>}
          {!!activity.price?.assumption && <Text style={styles.sub}>Budget assumption · {activity.price.assumption}</Text>}
          {!!activity.alternative && <Text style={styles.body}>Alternative · {activity.alternative}</Text>}
          {amount != null && activity.price?.status !== "user_confirmed" && <Text style={styles.sub}>Estimated cost. Verify before booking.</Text>}
        </View>
      )}
      {!!activity.maps_link && /^https:\/\//i.test(activity.maps_link) && <Pressable accessibilityRole="link" onPress={() => openWebLink(activity.maps_link)}><Text style={styles.link}>{activity.map_precision === "verified" ? "Open location on Maps" : "Search on Maps"}</Text></Pressable>}
      {activity.ticket_activities?.map((ticket, index) => /^https:\/\//i.test(ticket.url) && <Pressable key={index} accessibilityRole="link" onPress={() => openWebLink(ticket.url)}><Text style={styles.link}>{ticket.platform} · {ticket.kind === "product" ? "View ticket" : "Search tickets"}</Text></Pressable>)}
      {!!activity.booking_link && /^https:\/\//i.test(activity.booking_link) && <Pressable accessibilityRole="link" onPress={() => openWebLink(activity.booking_link)}><Text style={styles.link}>Booking link</Text></Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: mobileTheme.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: mobileTheme.colors.outline, padding: 16, gap: 6 },
  meta: { color: mobileTheme.colors.primary, fontSize: 12, fontWeight: "700" },
  name: { color: mobileTheme.colors.text, fontSize: 17, fontWeight: "700" },
  sub: { color: mobileTheme.colors.textMuted, fontSize: 13, lineHeight: 19 },
  body: { color: mobileTheme.colors.text, fontSize: 14, lineHeight: 22 },
  price: { color: mobileTheme.colors.textMuted, fontSize: 14, fontWeight: "600" },
  action: { minHeight: 36, justifyContent: "center" },
  link: { color: mobileTheme.colors.primary, fontSize: 14, fontWeight: "700" },
  details: { backgroundColor: mobileTheme.colors.surfaceMuted, borderRadius: 12, padding: 12, gap: 8 },
});
