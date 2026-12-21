import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { AccommodationBooking, Itinerary, TripRolePermissions } from "@travel/types";
import { designTokens } from "@travel/design-tokens";
import { workspaceRequest, type WorkspaceActivity } from "../lib/trip-workspace";
import { ItinerarySupportingSections } from "./ItinerarySupportingSections";
import { ItineraryTranslationControls } from "./ItineraryTranslationControls";
import { ItineraryFeedbackCard } from "./ItineraryFeedbackCard";

type Section = "Itinerary preview" | "Transport" | "Stays" | "Dining";
type Props = {
  tripId: string;
  section: Section;
  permissions: TripRolePermissions;
  onOpenSchedule?: () => void;
  onChanged?: () => void;
};
type Mode = "flight" | "train" | "bus" | "ferry" | "car" | "motorbike" | "bicycle" | "walking" | "other";
type CatalogPlace = {
  id: string; name: string; category: string; address: string | null;
  estimatedPrice: number | null; currency: string; source: string;
  lastVerifiedAt: string | null; matchReasons: string[];
};
type Booking = {
  id: string; mode: Mode; originName: string; destinationName: string;
  providerName: string | null; price: number | null; currency: string; bookingStatus: string;
};
const modes: Mode[] = ["flight", "train", "bus", "ferry", "car", "motorbike", "bicycle", "walking", "other"];
const statuses = ["planned", "reserved", "ticketed", "completed", "cancelled"];
const stayStatuses = ["planned", "selected", "booked", "cancelled", "completed"] as const;

function Action({ label, onPress, selected = false, disabled = false }: {
  label: string; onPress: () => void; selected?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress} style={[s.action, selected && s.selected, disabled && s.disabled]}>
    <Text style={[s.actionText, selected && s.selectedText]}>{label}</Text>
  </Pressable>;
}
function Field({ label, value, onChangeText, numeric = false }: {
  label: string; value: string; onChangeText: (value: string) => void; numeric?: boolean;
}) {
  return <View style={s.field}><Text style={s.label}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText}
      keyboardType={numeric ? "decimal-pad" : "default"} style={s.input} />
  </View>;
}
function safeLink(url?: string | null) {
  if (url && /^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => undefined);
}

export default function WorkspaceJourneySections({ tripId, section, permissions, onOpenSchedule, onChanged }: Props) {
  const base = "/api/trips/" + encodeURIComponent(tripId);
  const [plan, setPlan] = useState<Itinerary | null>(null);
  const [translatedPlan, setTranslatedPlan] = useState<Itinerary | null>(null);
  const [stays, setStays] = useState<AccommodationBooking[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [activities, setActivities] = useState<WorkspaceActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [mode, setMode] = useState<Mode>("train");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("VND");
  const [rooms, setRooms] = useState("1");
  const [guests, setGuests] = useState("2");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [stayStatus, setStayStatus] = useState<AccommodationBooking["booking_status"]>("planned");
  const [editingStay, setEditingStay] = useState<AccommodationBooking | null>(null);
  const [dayNumber, setDayNumber] = useState(1);
  const [mealTime, setMealTime] = useState("12:00");
  const [filter, setFilter] = useState("");
  const [catalog, setCatalog] = useState<CatalogPlace[]>([]);
  const [kind, setKind] = useState<"restaurant" | "cafe">("restaurant");

  const load = useCallback(async () => {
    if (section === "Transport") {
      setBookings(await workspaceRequest<Booking[]>(base + "/transport-bookings"));
      return;
    }
    const next = await workspaceRequest<Itinerary>(base + "/planning");
    setPlan(next);
    setTranslatedPlan(null);
    setCurrency(next.currency || "VND");
    if (section === "Stays") setStays(await workspaceRequest<AccommodationBooking[]>(base + "/accommodations"));
    if (section === "Itinerary preview") setActivities(await workspaceRequest<WorkspaceActivity[]>(base + "/activities"));
  }, [base, section]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setMessage(""); setPlan(null);
    setName(""); setCity(""); setPrice(""); setEditingStay(null); setCatalog([]);
    void load().catch((e: unknown) => {
      if (active) setError(e instanceof Error ? e.message : "Unable to load this section.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [load]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try { await work(); await load(); onChanged?.(); }
    catch (e) { setError(e instanceof Error ? e.message : "Request failed."); }
    finally { setBusy(false); }
  }
  function importPlan() {
    if (!plan || activities.length || !permissions.contribute) return;
    void run(async () => {
      for (const day of plan.days) for (const activity of day.activities) {
        const time = /^\d{2}:\d{2}/.exec(activity.time)?.[0];
        await workspaceRequest(base + "/activities", "POST", {
          title: activity.name, source_plan_item_id: activity.id, category: activity.category,
          scheduled_at: day.date && time ? day.date.slice(0, 10) + "T" + time + ":00+07:00" : undefined,
          location_name: day.city, estimated_cost: activity.cost ?? undefined, currency: plan.currency,
        });
      }
      setMessage("Activities added to the shared schedule.");
      onOpenSchedule?.();
    });
  }
  function saveTransport() {
    if (!origin.trim() || !destination.trim() || !/^[A-Z]{3}$/.test(currency.toUpperCase()) ||
      (price && (!Number.isFinite(Number(price)) || Number(price) < 0))) {
      setError("Enter an origin, destination, valid currency and nonnegative price."); return;
    }
    void run(async () => {
      await workspaceRequest(base + "/transport-bookings", "POST", {
        mode, origin_name: origin.trim(), destination_name: destination.trim(),
        price: price ? Number(price) : undefined, currency: currency.toUpperCase(), booking_status: "planned",
      });
      setOrigin(""); setDestination(""); setPrice(""); setMessage("Transport added.");
    });
  }
  function editStay(stay?: AccommodationBooking) {
    setEditingStay(stay ?? null); setName(stay?.name ?? ""); setCity(stay?.city ?? "");
    setRooms(String(stay?.rooms ?? 1)); setGuests(String(stay?.guests ?? plan?.num_travelers ?? 2));
    setCheckIn(stay?.check_in_date ?? ""); setCheckOut(stay?.check_out_date ?? "");
    setPrice(stay?.price_per_night == null ? "" : String(stay.price_per_night));
    setStayStatus(stay?.booking_status ?? "planned"); setCurrency(stay?.currency ?? plan?.currency ?? "VND");
  }
  function saveStay() {
    if (!name.trim() || !Number.isInteger(Number(rooms)) || Number(rooms) < 1 || Number(rooms) > 20 ||
      !Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > 20 ||
      !/^[A-Z]{3}$/.test(currency.toUpperCase()) ||
      (price && (!Number.isFinite(Number(price)) || Number(price) < 0)) ||
      (checkIn && !/^\d{4}-\d{2}-\d{2}$/.test(checkIn)) ||
      (checkOut && !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) ||
      (checkIn && checkOut && checkOut <= checkIn)) {
      setError("Check the stay name, dates, room and guest counts, currency and price."); return;
    }
    void run(async () => {
      await workspaceRequest(base + "/accommodations" + (editingStay ? "/" + encodeURIComponent(editingStay.id) : ""),
        editingStay ? "PATCH" : "POST", {
          name: name.trim(), city: city.trim(), rooms: Number(rooms), guests: Number(guests),
          check_in_date: checkIn || undefined, check_out_date: checkOut || undefined,
          price_per_night: price ? Number(price) : undefined, currency: currency.toUpperCase(),
          booking_status: stayStatus, locked: editingStay?.locked ?? false,
          ...(editingStay ? { version: editingStay.version } : {}),
        });
      editStay(); setMessage("Stay saved. Booking status is entered manually.");
    });
  }
  function searchDining() {
    const day = plan?.days.find((d) => d.day_number === dayNumber);
    if (!day) { setError("Choose a day first."); return; }
    const query = new URLSearchParams({ category: kind, limit: "20", currency: plan?.currency ?? "VND" });
    if (day.city_slug) query.set("citySlug", day.city_slug);
    if (filter.trim()) query.set("q", filter.trim());
    void run(async () => {
      setCatalog(await workspaceRequest<CatalogPlace[]>("/api/recommendations/places?" + query.toString()));
      setMessage("Catalog search completed.");
    });
  }
  function addDining(meal: { name: string; city?: string; address?: string | null; kind?: string }) {
    const day = plan?.days.find((d) => d.day_number === dayNumber);
    if (!day || !/^([01]\d|2[0-3]):[0-5]\d$/.test(mealTime)) {
      setError("Choose a day and a valid time (HH:mm)."); return;
    }
    void run(async () => {
      await workspaceRequest(base + "/activities", "POST", {
        title: meal.name, category: meal.kind === "cafe" ? "cafe" : "meal",
        location_name: meal.city ?? day.city, address: meal.address || undefined,
        currency: plan?.currency ?? "VND",
        scheduled_at: day.date ? day.date.slice(0, 10) + "T" + mealTime + ":00+07:00" : undefined,
      });
      setMessage("Dining added to schedule.");
    });
  }

  if (loading) return <ActivityIndicator color={designTokens.colors.primary} />;
  return <View style={s.container}>
    <Text style={s.eyebrow}>{section.toUpperCase()}</Text>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!!message && <Text accessibilityRole="alert" style={s.muted}>{message}</Text>}
    {!!error && <Action label="Retry loading" disabled={busy} onPress={() => void run(async () => {})} />}
    {section === "Itinerary preview" && plan && <>
      <ItineraryTranslationControls itinerary={plan} itineraryId={tripId} translationPath={`${base}/planning/translations`} onChange={setTranslatedPlan} />
      <Text style={s.heading}>{(translatedPlan ?? plan).title}</Text><Text style={s.muted}>{(translatedPlan ?? plan).overview}</Text>
      {permissions.contribute && (activities.length
        ? <Action label="Open schedule" onPress={() => onOpenSchedule?.()} selected />
        : <Action label="Add plan to schedule" onPress={importPlan} disabled={busy} selected />)}
      {(translatedPlan ?? plan).days.map((day) => <View key={day.day_number} style={s.card}>
        <Text style={s.heading}>Day {day.day_number} · {day.city}</Text>
        <Text style={s.muted}>{day.date} · {day.title}</Text>
        {day.activities.map((a, index) => <View key={a.id ?? index} style={s.item}>
          <Text style={s.label}>{a.time} · {a.name}</Text><Text style={s.muted}>{a.description}</Text>
        </View>)}
      </View>)}
      <ItinerarySupportingSections itinerary={translatedPlan ?? plan} />
      <ItineraryFeedbackCard tripId={tripId} />
    </>}
    {section === "Transport" && <>
      <Text style={s.heading}>Transport bookings</Text>
      {!bookings.length && <Text style={s.muted}>No transport bookings yet.</Text>}
      {bookings.map((b) => <View key={b.id} style={s.card}>
        <Text style={s.label}>{b.originName} → {b.destinationName}</Text>
        <Text style={s.muted}>{b.mode} · {b.bookingStatus} · {b.providerName ?? ""}</Text>
        {b.price != null && <Text style={s.muted}>{b.price} {b.currency}</Text>}
        {permissions.manageMembers && <View style={s.row}>{statuses.filter((v) => v !== b.bookingStatus).map((v) =>
          <Action key={v} label={v} disabled={busy} onPress={() => void run(async () => {
            await workspaceRequest(base + "/transport-bookings/" + encodeURIComponent(b.id), "PATCH", { booking_status: v });
            setMessage("Booking updated.");
          })} />)}</View>}
      </View>)}
      {permissions.contribute && <View style={s.card}>
        <Text style={s.heading}>Add transport</Text><View style={s.row}>{modes.map((v) =>
          <Action key={v} label={v} selected={mode === v} onPress={() => setMode(v)} />)}</View>
        <Field label="Origin" value={origin} onChangeText={setOrigin} />
        <Field label="Destination" value={destination} onChangeText={setDestination} />
        <Field label="Price" value={price} onChangeText={setPrice} numeric />
        <Field label="Currency" value={currency} onChangeText={setCurrency} />
        <Action label="Save transport" selected disabled={busy} onPress={saveTransport} />
      </View>}
    </>}
    {section === "Stays" && <>
      <Text style={s.heading}>Stays</Text>
      <Text style={s.muted}>Recommendations are suggestions. Opening a link does not book a room.</Text>
      {plan?.hotels.map((h, index) => <View key={h.id ?? index} style={s.card}>
        <Text style={s.label}>{h.name}</Text><Text style={s.muted}>{h.city} · {h.price_per_night || h.price_range}</Text>
        {!!h.note && <Text style={s.muted}>{h.note}</Text>}
        {!!h.booking_url && <Action label="Open booking link" onPress={() => safeLink(h.booking_url)} />}
        {!!h.airbnb_url && <Action label="Open Airbnb link" onPress={() => safeLink(h.airbnb_url)} />}
        {permissions.contribute && <Action label="Select stay" onPress={() => {
          editStay(); setName(h.name); setCity(h.city ?? ""); setStayStatus("selected");
          setPrice(h.nightly_estimate == null ? "" : String(h.nightly_estimate));
        }} />}
      </View>)}
      <Text style={s.heading}>Saved stays</Text>
      {!stays.length && <Text style={s.muted}>No stays saved yet.</Text>}
      {stays.map((stay) => <View key={stay.id} style={s.card}>
        <Text style={s.label}>{stay.name}</Text><Text style={s.muted}>{stay.check_in_date ?? "—"} → {stay.check_out_date ?? "—"} · {stay.booking_status}</Text>
        {permissions.contribute && <Action label="Edit stay" onPress={() => editStay(stay)} />}
      </View>)}
      {permissions.contribute && <View style={s.card}>
        <Text style={s.heading}>{editingStay ? "Edit stay" : "Add stay"}</Text>
        <Field label="Stay name" value={name} onChangeText={setName} /><Field label="City" value={city} onChangeText={setCity} />
        <Field label="Rooms" value={rooms} onChangeText={setRooms} numeric /><Field label="Guests" value={guests} onChangeText={setGuests} numeric />
        <Field label="Check-in YYYY-MM-DD" value={checkIn} onChangeText={setCheckIn} /><Field label="Check-out YYYY-MM-DD" value={checkOut} onChangeText={setCheckOut} />
        <Field label="Price per night" value={price} onChangeText={setPrice} numeric /><Field label="Currency" value={currency} onChangeText={setCurrency} />
        <View style={s.row}>{stayStatuses.map((v) => <Action key={v} label={v} selected={v === stayStatus} onPress={() => setStayStatus(v)} />)}</View>
        <Action label="Save stay" selected disabled={busy} onPress={saveStay} />
        {editingStay && <Action label="Cancel edit" onPress={() => editStay()} />}
      </View>}
    </>}
    {section === "Dining" && plan && <>
      <Text style={s.heading}>Dining recommendations</Text>
      <Text style={s.muted}>Confirm dietary and allergy information directly with the venue.</Text>
      <Field label="Filter restaurants" value={filter} onChangeText={setFilter} />
      <Text style={s.label}>Add to day</Text><View style={s.row}>{plan.days.map((day) =>
        <Action key={day.day_number} label={String(day.day_number)} selected={dayNumber === day.day_number} onPress={() => setDayNumber(day.day_number)} />)}</View>
      <Field label="Time HH:mm" value={mealTime} onChangeText={setMealTime} />
      <View style={s.row}>{(["restaurant", "cafe"] as const).map((v) =>
        <Action key={v} label={v} selected={kind === v} onPress={() => setKind(v)} />)}</View>
      <Action label="Search catalog" disabled={busy} onPress={searchDining} />
      {catalog.map((place) => <View key={place.id} style={s.card}>
        <Text style={s.label}>{place.name}</Text>
        {!!place.address && <Text style={s.muted}>{place.address}</Text>}
        {!!place.lastVerifiedAt && <Text style={s.muted}>Last verified · {place.lastVerifiedAt.slice(0, 10)}</Text>}
        <Text style={s.eyebrow}>{["ai_generated", "user_submission"].includes(place.source) ? "SUGGESTION · VERIFY" : "CATALOG DATA"}</Text>
        {permissions.contribute && <Action label="Add to schedule" selected disabled={busy}
          onPress={() => addDining({ ...place, kind: place.category === "cafe" ? "cafe" : "meal" })} />}
      </View>)}
      {plan.restaurants.map((r, index) => r.name.toLowerCase().includes(filter.toLowerCase()) && <View key={r.id ?? index} style={s.card}>
        <Text style={s.label}>{r.name}</Text><Text style={s.muted}>{r.city} · {r.cuisine} · {r.price_per_person || r.price_range}</Text>
        {!!r.note && <Text style={s.muted}>{r.note}</Text>}
        <Text style={s.eyebrow}>{r.evidence?.source === "catalog" ? "CATALOG DATA" : "SUGGESTION · VERIFY"}</Text>
        {permissions.contribute && <Action label="Add to schedule" selected disabled={busy} onPress={() => addDining(r)} />}
      </View>)}
    </>}
  </View>;
}

const c = designTokens.colors;
const s = StyleSheet.create({
  container: { gap: 12 },
  heading: { color: c.onSurface, fontSize: 21, fontWeight: "800" },
  eyebrow: { color: c.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.3 },
  muted: { color: c.onSurfaceVariant, fontSize: 14, lineHeight: 21 },
  label: { color: c.onSurface, fontSize: 15, fontWeight: "700" },
  card: { padding: 16, gap: 12, borderRadius: 22, backgroundColor: c.surfaceContainerLowest, borderWidth: 1, borderColor: c.outlineVariant },
  item: { padding: 12, gap: 5, borderRadius: 14, backgroundColor: c.surfaceContainerLow },
  field: { gap: 6 },
  input: { minHeight: 48, borderRadius: 14, backgroundColor: c.surfaceContainerHigh, color: c.onSurface, paddingHorizontal: 14, paddingVertical: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { backgroundColor: c.surfaceContainerHigh, borderRadius: 999, minHeight: 40, paddingHorizontal: 14, paddingVertical: 9, justifyContent: "center" },
  actionText: { color: c.onSurfaceVariant, fontWeight: "700", fontSize: 14 },
  selected: { backgroundColor: c.primary },
  selectedText: { color: c.onPrimary },
  disabled: { opacity: 0.5 },
  error: { color: c.error, fontSize: 14 },
});
