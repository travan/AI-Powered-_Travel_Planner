export type City = {
  slug: string;
  name: Record<string, string>;
  country: string;
  timezone: string;
  currency: string;
  lat: number | null;
  lon: number | null;
  popular: boolean;
};

export type CityPlace = {
  lat?: number | null;
  lon?: number | null;
  google_place_id?: string;
  source_url?: string;
  id?: string;
  last_verified_at?: string;
  name: string;
  type: string;
  category: string | null;
  address: string | null;
  tags: string[];
  price_level: string | null;
  rating: number | null;
  opening_hours: Record<string, string>;
  source: string;
};

export type CityActivity = {
  price?: import("@travel/types").ScopedPrice;
  id?: string;
  source_url?: string;
  last_verified_at?: string;
  title: string;
  category: string | null;
  tags: string[];
  estimated_cost: number | null;
  currency: string;
  duration_minutes: number | null;
  source: string;
  /** Dated source observation; an AI name alone never establishes an event. */
  event?: EventOccurrenceEvidence;
};

export type EventOccurrenceEvidence = {
  occurrence_id: string;
  source_id: string;
  source_url: string;
  license_url: string;
  city_slug: string;
  local_start_date: string;
  local_end_date: string;
  timezone: string;
  status: "scheduled" | "cancelled" | "postponed";
  observed_at: string;
  verified_at: string;
};

export type CityPlanningData = City & {
  /** A named public-place search completed recently, including zero matches. */
  source_alternatives_checked?: boolean;
  places: CityPlace[];
  activities: CityActivity[];
};
