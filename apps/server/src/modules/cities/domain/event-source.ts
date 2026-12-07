import type { City } from "./city.entity.js";

/** A source observation is evidence of a published date, not ticket availability. */
export type EventObservation = {
  source: string;
  source_event_id: string;
  source_url: string;
  license_url: string;
  title: string;
  city_slug: string;
  local_start_date: string;
  local_end_date: string;
  timezone: string;
  starts_at?: string;
  ends_at?: string;
  status: "scheduled" | "cancelled" | "postponed";
  observed_at: string;
  verified_at: string;
};

export interface DatedEventSource {
  readonly name: string;
  search(
    city: City,
    startDate: string,
    endDate: string,
    contact: string,
    signal: AbortSignal,
  ): Promise<EventObservation[]>;
}
