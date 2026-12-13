import type { Activity, Itinerary, TransportSegment } from "./itinerary";
import { isSystemActivityName } from "./planning-text";
export type ItineraryLocale = "en" | "vi";
export interface ItineraryTranslation {
  id: string;
  target_locale: ItineraryLocale;
  source_locale?: ItineraryLocale;
  source_version: string;
  source_revision: number;
  stale: boolean;
  texts: Record<string, string>;
  created_at: string;
}
/** Unverified AI suggestions can be descriptive labels. Preserve identified places and user edits. */
export function translatesActivityName(
  activity: Activity,
  lockedIds?: string[],
): boolean {
  if (activity.locked || (activity.id && lockedIds?.includes(activity.id)))
    return false;
  if (activity.evidence && activity.evidence.source !== "ai_suggestion")
    return false;
  if (
    activity.evidence?.source_id ||
    activity.evidence?.url ||
    activity.evidence?.verified_at ||
    activity.google_place_id ||
    activity.map_precision === "verified"
  )
    return false;
  return (
    isSystemActivityName(activity) ||
    activity.evidence?.source === "ai_suggestion"
  );
}

export function itineraryTextSegments(plan: Itinerary): Record<string, string> {
  const texts: Record<string, string> = {};
  const add = (path: string, value: unknown) => {
    if (typeof value === "string" && value.trim()) texts[path] = value;
  };
  const addTransport = (path: string, leg: TransportSegment) => {
    add(`${path}.price.assumption`, leg.price?.assumption);
    leg.options?.forEach((option, i) =>
      add(`${path}.options.${i}.note`, option.note),
    );
  };
  add("title", plan.title);
  add("overview", plan.overview);
  add("seasonal_notes.weather_note", plan.seasonal_notes?.weather_note);
  for (const field of ["highlights", "warnings"] as const)
    plan.seasonal_notes?.[field]?.forEach((s, i) =>
      add(`seasonal_notes.${field}.${i}`, s),
    );
  plan.days?.forEach((day, d) => {
    add(`days.${d}.title`, day.title);
    if (day.transport) addTransport(`days.${d}.transport`, day.transport);
    day.activities?.forEach((a, i) => {
      if (translatesActivityName(a, plan.locked_ids))
        add(`days.${d}.activities.${i}.name`, a.name);
      add(`days.${d}.activities.${i}.price.assumption`, a.price?.assumption);
      for (const field of ["description", "reason", "alternative"] as const)
        add(`days.${d}.activities.${i}.${field}`, a[field]);
      add(`days.${d}.activities.${i}.golden_moment.tip`, a.golden_moment?.tip);
      a.ticket_activities?.forEach((t, j) =>
        add(`days.${d}.activities.${i}.ticket_activities.${j}.note`, t.note),
      );
    });
  });
  plan.transport_summary?.forEach((leg, i) =>
    addTransport(`transport_summary.${i}`, leg),
  );
  plan.budget_breakdown?.items?.forEach((item, i) => {
    add(`budget_breakdown.items.${i}.label`, item.label);
    add(`budget_breakdown.items.${i}.assumption`, item.assumption);
  });
  plan.budget_breakdown?.missing_items?.forEach((label, i) =>
    add(`budget_breakdown.missing_items.${i}`, label),
  );
  plan.hotels?.forEach((h, i) => {
    add(`hotels.${i}.note`, h.note);
    add(`hotels.${i}.estimate_assumption`, h.estimate_assumption);
    add(`hotels.${i}.price.assumption`, h.price?.assumption);
  });
  plan.restaurants?.forEach((r, i) => {
    add(`restaurants.${i}.cuisine`, r.cuisine);
    add(`restaurants.${i}.note`, r.note);
    add(`restaurants.${i}.estimate_assumption`, r.estimate_assumption);
    add(`restaurants.${i}.price.assumption`, r.price?.assumption);
  });
  plan.suggestions?.forEach((s, i) => {
    add(`suggestions.${i}.description`, s.description);
    add(`suggestions.${i}.note`, s.note);
  });
  return texts;
}
export function isCompleteItineraryTranslation(
  segments: Record<string, string>,
  texts: unknown,
): texts is Record<string, string> {
  if (!texts || typeof texts !== "object" || Array.isArray(texts)) return false;
  const entries = Object.entries(texts);
  return (
    entries.length === Object.keys(segments).length &&
    entries.every(
      ([path, value]) =>
        Object.hasOwn(segments, path) &&
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.length <= 12000,
    )
  );
}

export function applyItineraryTranslation(
  plan: Itinerary,
  texts: Record<string, string>,
): Itinerary {
  const allowed = itineraryTextSegments(plan);
  if (!isCompleteItineraryTranslation(allowed, texts))
    throw new Error("TRANSLATION_INVALID_TEXT");
  const copy = structuredClone(plan);
  for (const [path, value] of Object.entries(texts)) {
    const parts = path.split(".");
    let target: Record<string, unknown> = copy as unknown as Record<
      string,
      unknown
    >;
    for (const part of parts.slice(0, -1))
      target = target[part] as Record<string, unknown>;
    target[parts.at(-1)!] = value;
  }
  return copy;
}
