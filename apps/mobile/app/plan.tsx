import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useLocalSearchParams } from "expo-router";
import { useState, useCallback } from "react";
import { useCitySearch } from "@travel/hooks";
import {
  TRIP_STYLES,
  createPlanningCriteria,
  validTripDate,
  countryReference,
  countryDestinationSlug,
  placeKey,
  buildGenerateRequest,
  createManualCity,
  resolveGenerateNavigationTarget,
  type CurrencyQuote,
  type GenerateResponse,
  type SelectedCity,
  type TripStyleKey,
} from "@travel/types";
import { mobileTheme } from "../lib/theme";
import { MOBILE_API_BASE_URL, mobileApiUrl } from "../lib/api";
import { getAuthSession } from "../lib/auth-provider";
import { savePendingSearchIntent } from "../lib/pending-search-intent";
import { convertPlannerAmount, currencyQuoteSource, getPlannerCurrencyQuote } from "../lib/planner-currency";
import { NativeDatePicker } from "../components/NativeDatePicker";

const CURRENCIES = ["USD", "VND", "EUR", "JPY", "THB", "GBP", "AUD", "SGD"] as const;

export default function PlanScreen() {
  const router = useRouter();
  const { initialCityQuery, initialStyle } = useLocalSearchParams<{
    initialCityQuery?: string;
    initialStyle?: string;
  }>();

  const [cityQuery, setCityQuery] = useState(initialCityQuery ?? "");
  const [cities, setCities] = useState<SelectedCity[]>([]);
  const [numDays, setNumDays] = useState("5");
  const [budget, setBudget] = useState("");
  const [origin, setOrigin] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [currencyOptionsOpen, setCurrencyOptionsOpen] = useState(false);
  const [currencyBusy, setCurrencyBusy] = useState(false);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [currencyQuote, setCurrencyQuote] = useState<CurrencyQuote | null>(null);
  const [pendingCurrency, setPendingCurrency] = useState<string | null>(null);
  const [customize, setCustomize] = useState(false);
  const [dateMode, setDateMode] = useState(false);
  const [flexibleMonth, setFlexibleMonth] = useState(false);
  const [travelMonth, setTravelMonth] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [returnToOrigin, setReturnToOrigin] = useState(true);
  const [style, setStyle] = useState<TripStyleKey>(
    (initialStyle as TripStyleKey | undefined) ?? "mid_range"
  );
  const [travelers, setTravelers] = useState("2");
  const [childAges, setChildAges] = useState("");
  const [transport, setTransport] = useState("suggest");
  const [stayType, setStayType] = useState("suggest");
  const [pace, setPace] = useState<"relaxed" | "balanced" | "packed">("balanced");
  const [interests, setInterests] = useState("");
  const [allergies, setAllergies] = useState("");
  const [cafePreference, setCafePreference] = useState("");
  const [mealBudget, setMealBudget] = useState("");
  const [independentDining, setIndependentDining] = useState(true);
  const [loading, setLoading] = useState(false);

  const { suggestions, loading: searchLoading } = useCitySearch(cityQuery, MOBILE_API_BASE_URL);

  const addCityFromSuggestion = useCallback((slug: string, name: string, names?: Record<string, string>) => {
    setCities((prev) => prev.some((city) => city.slug === slug)
      ? prev
      : [...prev, { slug, name, ...(names ? { names } : {}) }]);
    setCityQuery("");
  }, []);

  const addCity = useCallback(() => {
    const trimmed = cityQuery.trim();
    if (!trimmed) return;
    const country = countryReference(trimmed);
    if (country) {
      addCityFromSuggestion(countryDestinationSlug(country.country), country.names.en, country.names);
      return;
    }
    const matches = suggestions.filter((city) =>
      [city.slug, ...Object.values(city.name)].some((name) => placeKey(name) === placeKey(trimmed)));
    const match = matches.length === 1 ? matches[0] : undefined;
    if (match) {
      addCityFromSuggestion(match.slug, match.name.en ?? match.slug, match.name);
      return;
    }
    const selectedCity = createManualCity(trimmed);
    setCities((prev) => prev.some((city) => city.slug === selectedCity.slug)
      ? prev : [...prev, selectedCity]);
    setCityQuery("");
  }, [cityQuery, suggestions, addCityFromSuggestion]);

  const removeCity = useCallback((slug: string) => {
    setCities((prev) => prev.filter((c) => c.slug !== slug));
  }, []);

  const changeCurrency = useCallback(async (target: string) => {
    if (currencyBusy) return;
    setCurrencyError(null);
    if (target === currency) {
      setCurrencyOptionsOpen(false);
      return;
    }
    if (!budget.trim() && !mealBudget.trim()) {
      setCurrency(target);
      setCurrencyQuote(null);
      setCurrencyOptionsOpen(false);
      return;
    }
    setPendingCurrency(target);
    setCurrencyBusy(true);
    try {
      const quote = await getPlannerCurrencyQuote(currency, target);
      setBudget((value) => convertPlannerAmount(value, quote));
      setMealBudget((value) => convertPlannerAmount(value, quote));
      setCurrency(target);
      setCurrencyQuote(quote);
      setCurrencyOptionsOpen(false);
      setPendingCurrency(null);
    } catch {
      setCurrencyError("Exchange rate is unavailable. Your currency and amounts were not changed.");
    } finally {
      setCurrencyBusy(false);
    }
  }, [budget, currency, currencyBusy, mealBudget]);

  const handleGenerate = useCallback(async () => {
    const query = cityQuery.trim();
    const country = query ? countryReference(query) : null;
    const pendingCity = query
      ? country
        ? { slug: countryDestinationSlug(country.country), name: country.names.en, names: country.names }
        : createManualCity(query)
      : null;
    const selectedCities = pendingCity && !cities.some((city) => city.slug === pendingCity.slug)
      ? [...cities, pendingCity] : cities;
    if (!origin.trim() || selectedCities.length === 0) {
      Alert.alert("Trip details required", "Enter a departure point and at least one destination.");
      return;
    }
    if (dateMode && (!validTripDate(startDate) || !validTripDate(endDate) || endDate <= startDate)) {
      Alert.alert("Invalid dates", "Enter valid dates in YYYY-MM-DD format with the return after departure.");
      return;
    }
    if (flexibleMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(travelMonth)) {
      Alert.alert("Travel month required", "Choose a month in YYYY-MM format.");
      return;
    }
    const ages = childAges.split(",").map((age) => age.trim()).filter(Boolean).map(Number);
    if (!/^[A-Z]{3}$/.test(currency) || !Number.isInteger(Number(travelers)) ||
        Number(travelers) < 1 || ages.some((age) => !Number.isInteger(age) || age < 0 || age > 17) ||
        !Number.isInteger(Number(numDays)) || Number(numDays) < 1 ||
        (budget !== "" && (!Number.isFinite(Number(budget)) || Number(budget) < 0)) ||
        (mealBudget !== "" && (!Number.isFinite(Number(mealBudget)) || Number(mealBudget) < 0))) {
      Alert.alert("Invalid settings", "Check the duration, travelers, budget and currency.");
      return;
    }
    const planning = createPlanningCriteria();
    planning.journey.origin = { label: origin.trim(), source: "manual" };
    planning.journey.destinations = selectedCities.map((city) => city.slug);
    planning.journey.return_to_origin = returnToOrigin;
    if (endpoint.trim()) planning.journey.endpoint = { label: endpoint.trim(), source: "manual" };
    planning.travelers.adults = Number(travelers);
    planning.travelers.child_ages = ages;
    planning.transport_preferences.mode = transport;
    planning.stay_preferences.type = stayType;
    planning.experience_preferences.pace = pace;
    planning.experience_preferences.interests = interests.split(",").map((value) => value.trim()).filter(Boolean);
    planning.dining_preferences.allergies = allergies.split(",").map((value) => value.trim()).filter(Boolean);
    planning.dining_preferences.cafe = cafePreference.trim();
    planning.dining_preferences.per_person_budget = mealBudget ? Number(mealBudget) : undefined;
    planning.dining_preferences.independent_only = independentDining;
    planning.budget = { currency, ...(budget ? { total: Number(budget) } : {}) };
    const requestPayload = { ...buildGenerateRequest({
      cities: selectedCities,
      use_date_range: dateMode,
      start_date: startDate,
      end_date: endDate,
      num_days: numDays,
      budget,
      currency,
      trip_style: style,
      num_travelers: travelers,
      locale: "en",
    }), ...(flexibleMonth ? { flexible_month: travelMonth } : {}), planning };

    setLoading(true);
    try {
      const session = await getAuthSession();

      if (!session?.access_token) {
        await savePendingSearchIntent(requestPayload);
        router.push("/login");
        return;
      }

      const res = await fetch(mobileApiUrl("/api/itinerary/generate"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(requestPayload),
      });
      if (!res.ok) throw new Error("Generation failed");
      const response = await res.json() as GenerateResponse;
      if (response.status === "unsupported") {
        Alert.alert("Itinerary not available", response.message);
        return;
      }
      const target = resolveGenerateNavigationTarget(response);

      if (!target) {
        throw new Error("Generation response is missing the next route target.");
      }

      router.replace({
        pathname: "/trips",
        params: {
          id: target.id,
          source: target.kind,
        },
      });
    } catch (e: unknown) {
      Alert.alert("Error", e instanceof Error ? e.message : "Failed to generate");
    } finally {
      setLoading(false);
    }
  }, [cities, cityQuery, origin, dateMode, flexibleMonth, travelMonth, startDate, endDate, numDays, budget, currency, style, travelers, childAges, endpoint, returnToOrigin, transport, stayType, pace, interests, allergies, cafePreference, mealBudget, independentDining, router]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="mobile-plan-screen">
      <Text style={styles.heading}>Plan your trip</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Departure point *</Text>
        <TextInput testID="mobile-plan-origin" style={styles.input} placeholder="City or airport" placeholderTextColor={mobileTheme.colors.textMuted}
          value={origin} onChangeText={setOrigin} />
        <Text style={styles.label}>Destinations *</Text>
        <View style={styles.row}>
          <TextInput testID="mobile-plan-city-input" style={[styles.input, { flex: 1 }]}
            placeholder="Search a city or country" placeholderTextColor={mobileTheme.colors.textMuted}
            value={cityQuery} onChangeText={setCityQuery} onSubmitEditing={addCity} returnKeyType="done" />
          <TouchableOpacity testID="mobile-plan-add-city" style={styles.addBtn} onPress={addCity} accessibilityLabel="Add destination">
            <Text style={styles.addBtnText}>+</Text>
          </TouchableOpacity>
        </View>
        {cityQuery.length >= 2 && (
          <View style={styles.suggestionList}>
            {searchLoading && <Text style={styles.suggestionItem}>Searching…</Text>}
            {!searchLoading && suggestions.length === 0 && <Text style={styles.suggestionItem}>Add your entry with +</Text>}
            {suggestions.map((s) => (
              <TouchableOpacity key={s.slug} style={styles.suggestionItem}
                onPress={() => addCityFromSuggestion(s.slug, s.name["en"] ?? s.slug, s.name)}>
                <Text style={styles.suggestionText}>{s.name["en"] ?? s.slug}</Text>
                <Text style={styles.hint}>{s.country}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.chips}>
          {cities.map((city, index) => (
            <TouchableOpacity key={city.slug} style={styles.chip} onPress={() => removeCity(city.slug)}
              accessibilityLabel={`Remove ${city.name}`}>
              <Text style={styles.chipText}>{index + 1}. {city.name}  ×</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.generateBtn} onPress={handleGenerate} disabled={loading} testID="mobile-plan-generate">
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.generateText}>Generate itinerary</Text>}
        </TouchableOpacity>
      </View>
      <TouchableOpacity style={styles.settings} onPress={() => setCustomize(!customize)} accessibilityRole="button"
        accessibilityState={{ expanded: customize }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.settingsTitle}>Customize your trip</Text>
          <Text style={styles.hint}>{dateMode ? "Travel dates" : flexibleMonth ? `${travelMonth || "Flexible month"} · ${numDays} days` : `${numDays} days`} · {Number(travelers) + childAges.split(",").filter((age) => age.trim()).length} travelers · {currency}</Text>
        </View>
        <Text style={styles.chevron}>{customize ? "⌃" : "⌄"}</Text>
      </TouchableOpacity>
      {customize && <View style={styles.card}>
        <Text style={styles.label}>When</Text>
        <View style={styles.chips}>
          {["Day count", "Flexible month", "Travel dates"].map((label) => (
            <TouchableOpacity key={label} style={[styles.option, ((label === "Travel dates" && dateMode) || (label === "Flexible month" && flexibleMonth) || (label === "Day count" && !dateMode && !flexibleMonth)) && styles.optionActive]}
              onPress={() => { setDateMode(label === "Travel dates"); setFlexibleMonth(label === "Flexible month"); }}><Text style={styles.optionText}>{label}</Text></TouchableOpacity>
          ))}
        </View>
        {dateMode ? <>
          <NativeDatePicker label="Departure date" value={startDate} onChange={setStartDate} testID="mobile-departure-date" />
          <NativeDatePicker label="Return date" value={endDate} onChange={setEndDate} minimumDate={startDate || undefined} testID="mobile-return-date" />
        </> : <>
          {flexibleMonth && <>
            <Text style={styles.label}>Travel month</Text>
            <TextInput style={styles.input} placeholder="YYYY-MM" value={travelMonth} onChangeText={setTravelMonth} />
          </>}
          <Text style={styles.label}>Number of days</Text>
          <TextInput style={styles.input} keyboardType="number-pad" value={numDays} onChangeText={setNumDays} />
        </>}
        <Text style={styles.label}>Budget (optional)</Text>
        <View style={styles.row}>
          <TextInput style={[styles.input, { flex: 1 }]} keyboardType="decimal-pad" value={budget} onChangeText={setBudget} placeholder="Total" />
          <TouchableOpacity
            style={styles.currencyPicker}
            onPress={() => setCurrencyOptionsOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel={`Currency: ${currency}`}
            accessibilityState={{ expanded: currencyOptionsOpen }}
            testID="mobile-plan-currency"
            disabled={currencyBusy}
          >
            <Text style={styles.currencyText}>{currency}</Text>
            <Text style={styles.currencyChevron}>{currencyOptionsOpen ? "⌃" : "⌄"}</Text>
          </TouchableOpacity>
        </View>
        {currencyOptionsOpen && (
          <View style={styles.currencyOptions} accessibilityRole="radiogroup" accessibilityLabel="Currency">
            {CURRENCIES.map((option) => (
              <TouchableOpacity
                key={option}
                style={[styles.option, styles.currencyOption, currency === option && styles.optionActive]}
                onPress={() => void changeCurrency(option)}
                accessibilityRole="radio"
                accessibilityState={{ selected: currency === option }}
                testID={`mobile-plan-currency-${option}`}
                disabled={currencyBusy}
              >
                <Text style={[styles.optionText, currency === option && styles.currencySelectedText]}>{option}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {currencyBusy && <Text style={styles.currencyStatus} accessibilityRole="progressbar">Converting budget…</Text>}
        {!!currencyError && (
          <View style={styles.currencyNotice} accessibilityRole="alert">
            <Text style={styles.currencyError}>{currencyError}</Text>
            {!!pendingCurrency && <TouchableOpacity onPress={() => void changeCurrency(pendingCurrency)} accessibilityRole="button">
              <Text style={styles.currencyRetry}>Try again</Text>
            </TouchableOpacity>}
          </View>
        )}
        {!!currencyQuote && !currencyBusy && (
          <Text style={styles.currencyStatus}>
            Indicative rate {currencyQuote.from} → {currencyQuote.to} · {currencyQuote.rate} · updated {new Date(currencyQuote.updated_at).toLocaleDateString()} · {currencyQuoteSource(currencyQuote)}
          </Text>
        )}
        <Text style={styles.label}>Trip style</Text>
        <View style={styles.chips}>
          {TRIP_STYLES.map((item) => (
            <TouchableOpacity key={item.key} onPress={() => setStyle(item.key)}
              style={[styles.option, style === item.key && styles.optionActive]}
              accessibilityState={{ selected: style === item.key }}>
              <Text style={[styles.optionText, style === item.key && styles.chipText]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.label}>Travelers</Text>
        <TextInput style={styles.input} keyboardType="number-pad" value={travelers} onChangeText={setTravelers} />
        <Text style={styles.label}>Children’s ages (comma separated)</Text>
        <TextInput style={styles.input} keyboardType="numbers-and-punctuation" placeholder="e.g. 6, 10" value={childAges} onChangeText={setChildAges} />
        <Text style={styles.label}>Final destination (optional)</Text>
        <TextInput style={styles.input} placeholder="Defaults to selected destination" value={endpoint} onChangeText={setEndpoint} />
        <TouchableOpacity style={styles.option} onPress={() => setReturnToOrigin(!returnToOrigin)} accessibilityRole="checkbox" accessibilityState={{ checked: returnToOrigin }}>
          <Text style={styles.optionText}>{returnToOrigin ? "✓ " : "□ "}Return to departure point</Text>
        </TouchableOpacity>
        <Text style={styles.label}>Main transport</Text>
        <View style={styles.chips}>{([ ["suggest", "Suggest"], ["flight", "Flight"], ["train", "Train"], ["bus", "Bus"], ["car", "Car"], ["motorbike", "Motorbike"], ["ferry", "Ferry"] ] as const).map(([value, label]) => <TouchableOpacity key={value} style={[styles.option, transport === value && styles.optionActive]} onPress={() => setTransport(value)}><Text style={styles.optionText}>{label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>Accommodation</Text>
        <View style={styles.chips}>{([ ["suggest", "Suggest"], ["hotel", "Hotel"], ["homestay", "Homestay"], ["apartment", "Apartment"], ["resort", "Resort"], ["hostel", "Hostel"], ["already_booked", "Booked"], ["none", "None"] ] as const).map(([value, label]) => <TouchableOpacity key={value} style={[styles.option, stayType === value && styles.optionActive]} onPress={() => setStayType(value)}><Text style={styles.optionText}>{label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>Experience pace</Text>
        <View style={styles.chips}>{([ ["relaxed", "Relaxed"], ["balanced", "Balanced"], ["packed", "Packed"] ] as const).map(([value, label]) => <TouchableOpacity key={value} style={[styles.option, pace === value && styles.optionActive]} onPress={() => setPace(value)}><Text style={styles.optionText}>{label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>Interests (comma separated)</Text>
        <TextInput style={styles.input} placeholder="Heritage, nature, local experiences" value={interests} onChangeText={setInterests} />
        <Text style={styles.label}>Food allergies (comma separated)</Text>
        <TextInput style={styles.input} placeholder="Allergies to confirm with venues" value={allergies} onChangeText={setAllergies} />
        <Text style={styles.label}>Meal budget per person (optional)</Text>
        <TextInput style={styles.input} keyboardType="decimal-pad" value={mealBudget} onChangeText={setMealBudget} />
        <Text style={styles.label}>Cafe preference</Text>
        <TextInput style={styles.input} placeholder="Let the planner suggest" value={cafePreference} onChangeText={setCafePreference} />
        <TouchableOpacity style={styles.option} onPress={() => setIndependentDining(!independentDining)} accessibilityRole="checkbox" accessibilityState={{ checked: independentDining }}><Text style={styles.optionText}>{independentDining ? "✓ " : "□ "}Prefer independent local dining</Text></TouchableOpacity>
      </View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: mobileTheme.colors.background },
  content: { padding: 16, paddingTop: 24, paddingBottom: 140, gap: 16, maxWidth: 760, width: "100%", alignSelf: "center" },
  heading: { fontSize: 26, fontWeight: "700", color: mobileTheme.colors.text, letterSpacing: -0.5 },
  card: { backgroundColor: mobileTheme.colors.surface, borderRadius: mobileTheme.radius.lg, borderWidth: 1, borderColor: mobileTheme.colors.outlineSoft, padding: mobileTheme.spacing.xl, gap: mobileTheme.spacing.md },
  label: { fontSize: 14, fontWeight: "600", color: mobileTheme.colors.text },
  input: { backgroundColor: mobileTheme.colors.surfaceHigh, borderRadius: 24, paddingHorizontal: 20, minHeight: 56, fontSize: 16, color: mobileTheme.colors.text },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  currencyPicker: { width: 104, minHeight: 56, paddingHorizontal: 16, borderRadius: 24, backgroundColor: mobileTheme.colors.surfaceHigh, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  currencyText: { fontSize: 16, fontWeight: "700", color: mobileTheme.colors.text },
  currencyChevron: { fontSize: 18, color: mobileTheme.colors.primary },
  currencyOptions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  currencyOption: { minWidth: 72, alignItems: "center" },
  currencySelectedText: { color: mobileTheme.colors.primary },
  currencyStatus: { fontSize: 12, color: mobileTheme.colors.textMuted },
  currencyNotice: { gap: 4, borderRadius: 12, backgroundColor: "#fff0ee", padding: 12 },
  currencyError: { fontSize: 13, color: "#9d261b" },
  currencyRetry: { fontSize: 14, fontWeight: "700", color: mobileTheme.colors.primaryStrong },
  addBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: mobileTheme.colors.primary, alignItems: "center", justifyContent: "center" },
  addBtnText: { color: "#fff", fontSize: 24, fontWeight: "600" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { backgroundColor: mobileTheme.colors.primaryFixed, borderRadius: mobileTheme.radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 14, color: mobileTheme.colors.primary, fontWeight: "600" },
  option: { borderRadius: 999, borderWidth: 1, borderColor: mobileTheme.colors.outline, paddingHorizontal: 14, paddingVertical: 10 },
  optionActive: { backgroundColor: mobileTheme.colors.primaryFixed, borderColor: mobileTheme.colors.primary },
  optionText: { fontSize: 14, color: mobileTheme.colors.textMuted, fontWeight: "600" },
  generateBtn: { marginTop: 8, backgroundColor: mobileTheme.colors.primary, borderRadius: 999, minHeight: 60, alignItems: "center", justifyContent: "center" },
  generateText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  settings: { backgroundColor: mobileTheme.colors.surface, borderRadius: mobileTheme.radius.md, borderWidth: 1, borderColor: mobileTheme.colors.outlineSoft, padding: 16, flexDirection: "row", alignItems: "center" },
  settingsTitle: { fontSize: 16, fontWeight: "700", color: mobileTheme.colors.text },
  hint: { fontSize: 13, color: mobileTheme.colors.textMuted },
  chevron: { fontSize: 22, color: mobileTheme.colors.primary },
  suggestionList: { borderWidth: 1, borderColor: mobileTheme.colors.outline, borderRadius: 14, overflow: "hidden" },
  suggestionItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: mobileTheme.colors.surfaceMuted },
  suggestionText: { fontSize: 15, fontWeight: "600", color: mobileTheme.colors.text },
});
