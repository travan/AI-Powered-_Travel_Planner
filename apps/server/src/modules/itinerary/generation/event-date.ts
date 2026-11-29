/** A dated event is usable only when its source date matches the planned visit. */
export function eventDate(tags: string[]): string | undefined {
  const value = tags.find((tag) => tag.startsWith("event_date:"))?.slice(11);
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
    ? value
    : undefined;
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
