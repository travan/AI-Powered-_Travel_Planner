import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { Itinerary } from "@travel/types";
import { itineraryRoute, routeLabels } from "@travel/types";
import { mobileTheme } from "../lib/theme";

function Link({ label, url }: { label: string; url?: string }) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  return <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(url).catch(() => {}); }} style={styles.linkTouch}><Text style={styles.link}>{label}</Text></Pressable>;
}

export function ItinerarySupportingSections({ itinerary }: { itinerary: Itinerary }) {
  const [showBudgetItems, setShowBudgetItems] = useState(false);
  const budget = itinerary.budget_breakdown;
  const route = routeLabels(itineraryRoute(itinerary), itinerary.locale ?? "en");
  const categories = budget ? [
    ["Accommodation", budget.accommodation], ["Food", budget.food],
    ["Activities", budget.activities], ["Transport", budget.transport],
    ["Contingency", budget.contingency],
  ] as const : [];
  return (
    <>
      {!!(route.length || itinerary.planning || itinerary.issues?.length) && (
        <View style={styles.section} accessibilityLabel="Journey summary">
          <Text style={styles.heading}>Journey summary</Text>
          <View style={styles.card}>
            {!!route.length && <Text style={styles.body}>{route.join("  →  ")}</Text>}
            {itinerary.planning && <Text style={styles.muted}>{itinerary.num_days} days · {itinerary.planning.travelers.adults} adults · {itinerary.planning.travelers.child_ages.length} children · {itinerary.planning.stay_preferences.rooms} rooms</Text>}
            {!!itinerary.issues?.length && <View style={styles.inset}><Text style={styles.name}>Check before booking</Text>{itinerary.issues.map((issue, i) => <Text key={`${issue.code}-${i}`} style={styles.muted}>{issue.severity === "error" ? "Needs correction: " : ""}{issue.message}</Text>)}</View>}
          </View>
        </View>
      )}
      {!!itinerary.weather?.length && (
        <View style={styles.section} accessibilityLabel="Daily weather">
          <Text style={styles.heading}>Weather by city and travel date</Text>
          {itinerary.weather.map((weather, i) => {
            const city = itinerary.city_catalog?.[weather.city_slug]?.name.en ?? weather.city_slug;
            return <View key={`${weather.city_slug}-${weather.date}-${i}`} style={styles.card}>
              <Text style={styles.name}>{city} · {weather.date}</Text>
              <Text style={styles.body}>{weather.status === "forecast" ? "Forecast" : weather.status === "climate" ? `Monthly climate normals (${weather.climate_period ?? ""}); travel-date forecast unavailable` : "Weather unavailable for this travel date"}{weather.partial ? " · Partial day" : ""}</Text>
              {weather.temperature_min != null && weather.temperature_max != null && <Text style={styles.body}>{weather.temperature_min.toFixed(1)}–{weather.temperature_max.toFixed(1)} °C{weather.precipitation_mm != null ? ` · Rain: ${weather.precipitation_mm.toFixed(1)} mm` : ""}</Text>}
              {weather.reference_only && <Text style={styles.muted}>Today for reference; choose travel dates for a trip forecast.</Text>}
              {weather.updated_at && <Text style={styles.muted}>Updated {new Date(weather.updated_at).toLocaleString("en", { timeZone: weather.timezone })} ({weather.timezone})</Text>}
              <Link label="Weather source" url={weather.source_url} />
            </View>;
          })}
        </View>
      )}
      {!!itinerary.seasonal_notes && (
        <View style={styles.section}>
          <Text style={styles.heading}>Seasonal notes</Text>
          <View style={styles.card}>
            <Text style={styles.name}>{itinerary.seasonal_notes.travel_month}</Text>
            <Text style={styles.body}>{itinerary.seasonal_notes.weather_note}</Text>
            {!!itinerary.seasonal_notes.daylight_hours && <Text style={styles.muted}>Daylight: {itinerary.seasonal_notes.daylight_hours} · Sunrise {itinerary.seasonal_notes.sunrise_time} · Sunset {itinerary.seasonal_notes.sunset_time}</Text>}
            {itinerary.seasonal_notes.highlights.map((note, i) => <Text key={`highlight-${i}`} style={styles.body}>• {note}</Text>)}
            {itinerary.seasonal_notes.warnings.map((note, i) => <Text key={`warning-${i}`} style={styles.muted}>⚠ {note}</Text>)}
          </View>
        </View>
      )}
      {!!itinerary.transport_summary?.length && (
        <View style={styles.section}>
          <Text style={styles.heading}>Getting Around</Text>
          {itinerary.transport_summary.filter(route => route?.from && route?.to).map((route, i) => (
            <View key={route.id ?? i} style={styles.card}>
              <Text style={styles.name}>{route.from} → {route.to}</Text>
              <Text style={styles.muted}>{route.recommended_mode?.replace(/_/g, " ") ?? "Transport to be confirmed"}</Text>
              <Text style={styles.body}>{route.price?.amount != null ? `${route.price.currency} ${route.price.amount.toLocaleString()} / ${route.price.scope}` : "Not estimated yet"}</Text>
              {!!route.price?.assumption && <Text style={styles.muted}>{route.price.assumption}</Text>}
              {route.booking_links?.map((link, j) => <Link key={j} label={`${link.platform} · ${link.kind}`} url={link.url} />)}
              {route.options?.map((option, j) => (
                <View key={j} style={styles.inset}>
                  <Text style={styles.name}>{option.provider}</Text>
                  <Text style={styles.muted}>{[option.type, option.price_range, option.duration].filter(Boolean).join(" · ")}</Text>
                  <Link label="Check options" url={option.booking_url} />
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
      {!!(itinerary.hotels?.length || itinerary.restaurants?.length) && (
        <View style={styles.section}>
          <Text style={styles.heading}>Stay & dining suggestions</Text>
          <Text style={styles.muted}>Confirm availability and current prices before booking. No rooms or tables have been reserved.</Text>
          {itinerary.hotels?.map((hotel, i) => (
            <View key={hotel.id ?? `hotel-${i}`} style={styles.card}>
              <Text style={styles.name}>{hotel.name}</Text>
              <Text style={styles.muted}>{[hotel.city, hotel.address].filter(Boolean).join(" · ")}</Text>
              {!!hotel.price_per_night && <Text style={styles.body}>{hotel.price_per_night}</Text>}
              {hotel.nightly_estimate != null && <Text style={styles.muted}>Planning allowance · {itinerary.currency} {hotel.nightly_estimate.toLocaleString()} / room / night</Text>}
              {!!hotel.note && <Text style={styles.body}>{hotel.note}</Text>}
              <Link label="Search / open Maps" url={hotel.maps_link} />
              <Link label="Check rooms" url={hotel.booking_url} />
              {hotel.booking_links?.map((link, j) => <Link key={j} label={link.platform} url={link.url} />)}
            </View>
          ))}
          {itinerary.restaurants?.map((restaurant, i) => (
            <View key={restaurant.id ?? `restaurant-${i}`} style={styles.card}>
              <Text style={styles.name}>{restaurant.name}</Text>
              <Text style={styles.muted}>{[restaurant.city, restaurant.cuisine, restaurant.address].filter(Boolean).join(" · ")}</Text>
              {!!restaurant.price_per_person && <Text style={styles.body}>{restaurant.price_per_person}</Text>}
              {!!restaurant.note && <Text style={styles.body}>{restaurant.note}</Text>}
              <Link label="Search / open Maps" url={restaurant.maps_link} />
            </View>
          ))}
        </View>
      )}
      {budget && (
        <View style={styles.section}>
          <Text style={styles.heading}>Budget Breakdown</Text>
          <View style={styles.card}>
            <Text style={styles.name}>{budget.complete === false ? "Subtotal of priced items" : "Estimated total"} · {budget.currency ?? itinerary.currency} {budget.total?.toLocaleString()}</Text>
            {budget.complete === false && <Text style={styles.muted}>Includes priced items only. This is not the full trip cost.</Text>}
            {budget.items?.some(item => item.basis === "planning_estimate") && <Text style={styles.muted}>Planning allowances cover the group and are not confirmed quotes.</Text>}
            {categories.filter(([, amount]) => amount > 0).map(([label, amount]) => (
              <View key={label} style={styles.row}>
                <Text style={styles.body}>{label}</Text>
                <Text style={styles.body}>{budget.currency ?? itinerary.currency} {amount.toLocaleString()} · {budget.total > 0 ? Math.round((amount / budget.total) * 100) : 0}%</Text>
              </View>
            ))}
            {budget.transport_details && Object.entries(budget.transport_details).filter(([, amount]) => amount != null && Number.isFinite(amount)).map(([kind, amount]) => (
              <View key={kind} style={styles.row}>
                <Text style={styles.body}>{kind.replace(/_/g, " ")}</Text>
                <Text style={styles.body}>{budget.currency ?? itinerary.currency} {amount?.toLocaleString()}</Text>
              </View>
            ))}
            {!!budget.items?.length && <>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showBudgetItems }} onPress={() => setShowBudgetItems(value => !value)} style={styles.budgetToggle}>
                <Text style={styles.link}>{showBudgetItems ? "Hide itemized group budget" : "Show itemized group budget"}</Text>
                <Text style={styles.link}>{showBudgetItems ? "⌃" : "⌄"}</Text>
              </Pressable>
              {showBudgetItems && budget.items.map(item => (
                <View key={item.id} style={styles.inset}>
                  <View style={styles.row}>
                    <Text style={[styles.body, styles.itemLabel]}>{item.label}</Text>
                    <Text style={[styles.body, styles.itemAmount]}>{item.amount == null ? "Not estimated yet" : `${budget.currency ?? itinerary.currency} ${item.amount.toLocaleString()}`}</Text>
                  </View>
                  {!!item.assumption && <Text style={styles.muted}>{item.assumption}</Text>}
                </View>
              ))}
            </>}
            {!!budget.missing_items?.length && <View style={styles.inset}>
              <Text style={styles.name}>Items not estimated yet</Text>
              {budget.missing_items.map((item, index) => <Text key={`${index}-${item}`} style={styles.muted}>• {item}</Text>)}
            </View>}
            {budget.complete !== false && (budget.per_person != null || budget.per_day != null) && <View style={styles.inset}>
              {budget.per_person != null && <Text style={styles.body}>Per person: {budget.currency ?? itinerary.currency} {budget.per_person.toLocaleString()}</Text>}
              {budget.per_day != null && <Text style={styles.body}>Per day: {budget.currency ?? itinerary.currency} {budget.per_day.toLocaleString()}</Text>}
            </View>}
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { fontSize: 22, fontWeight: "800", color: mobileTheme.colors.text, letterSpacing: -0.5 },
  card: { backgroundColor: mobileTheme.colors.surface, borderRadius: 18, borderWidth: 1, borderColor: mobileTheme.colors.outline, padding: 16, gap: 8 },
  inset: { backgroundColor: mobileTheme.colors.surfaceMuted, borderRadius: 12, padding: 12, gap: 4 },
  name: { fontSize: 16, fontWeight: "700", color: mobileTheme.colors.text },
  body: { fontSize: 14, lineHeight: 21, color: mobileTheme.colors.text },
  muted: { fontSize: 13, lineHeight: 19, color: mobileTheme.colors.textMuted },
  linkTouch: { minHeight: 36, justifyContent: "center" },
  link: { fontSize: 14, fontWeight: "700", color: mobileTheme.colors.primary },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  budgetToggle: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.colors.outline, paddingHorizontal: 12 },
  itemLabel: { flex: 1 },
  itemAmount: { flexShrink: 1, textAlign: "right", fontWeight: "700" },
});
