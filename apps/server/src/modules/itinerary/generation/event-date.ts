import type {
  CityActivity,
  EventOccurrenceEvidence,
} from "../../cities/domain/city.entity.js";

const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const isEventEvidenceId = (value: string | undefined): boolean =>
  !!value && /^event:[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(value);

/** The timestamp means the source was checked, not that tickets are available. */
export function eventEligibleOnDate(
  event: EventOccurrenceEvidence,
  citySlug: string,
  date: string,
  now = Date.now(),
): boolean {
  const checked = Date.parse(event.verified_at);
  return (
    event.status === "scheduled" &&
    event.city_slug === citySlug &&
    validDate(date) &&
    validDate(event.local_start_date) &&
    validDate(event.local_end_date) &&
    event.local_start_date <= date &&
    date <= event.local_end_date &&
    /^https:\/\//.test(event.source_url) &&
    /^https:\/\//.test(event.license_url) &&
    !!event.source_id &&
    !!event.occurrence_id &&
    Number.isFinite(checked) &&
    checked <= now &&
    now - checked <= 86_400_000
  );
}

/** Only a catalog occurrence ID, never a model-proposed title, can ground a claim. */
export function eventForEvidence(
  activities: CityActivity[],
  occurrenceId: string | undefined,
  citySlug: string,
  date: string,
  now = Date.now(),
): CityActivity | undefined {
  if (!isEventEvidenceId(occurrenceId)) return undefined;
  return activities.find((activity) => {
    const event = activity.event;
    return (
      !!event &&
      event.occurrence_id === occurrenceId &&
      activity.id === occurrenceId &&
      eventEligibleOnDate(event, citySlug, date, now)
    );
  });
}

/** Legacy tags remain a date hint, never stand-alone source evidence. */
export function eventDate(tags: string[]): string | undefined {
  const value = tags.find((tag) => tag.startsWith("event_date:"))?.slice(11);
  return value && validDate(value) ? value : undefined;
}

export function availableForTrip(
  tags: string[],
  start?: string,
  end?: string,
): boolean {
  if (!tags.some((tag) => tag.startsWith("event_date:"))) return true;
  const date = eventDate(tags);
  return !!date && !!start && !!end && date >= start && date <= end;
}

export function availableOnDate(tags: string[], date: string): boolean {
  if (!tags.some((tag) => tag.startsWith("event_date:"))) return true;
  return !!date && eventDate(tags) === date;
}
