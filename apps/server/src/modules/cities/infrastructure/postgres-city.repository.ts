import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import * as travelTypes from "@travel/types";
import {
  SQL_CLIENT,
  type SqlClient,
} from "../../../database/database.tokens.js";
import type {
  City,
  CityActivity,
  CityPlace,
  CityPlanningData,
} from "../domain/city.entity.js";
import type { CityRepository } from "../domain/city.repository.js";

type CityRow = {
  slug: string;
  name: Record<string, string>;
  country: string;
  timezone: string;
  currency: string;
  lat: number | null;
  lon: number | null;
  popular: boolean;
};

type CityPlaceRow = CityPlace;
type CityActivityRow = CityActivity;
type EventRow = {
  id: string;
  source: string;
  source_event_id: string;
  source_url: string;
  license_url: string;
  title: string;
  city_slug: string;
  local_start_date: string;
  local_end_date: string;
  timezone: string;
  status: "scheduled" | "cancelled" | "postponed";
  observed_at: string;
  verified_at: string;
};

// tsx exposes this CommonJS workspace package through default; bundlers use named exports.
const { slugifyCityName } =
  (travelTypes as unknown as { default?: typeof travelTypes }).default ??
  travelTypes;

@Injectable()
export class PostgresCityRepository implements CityRepository {
  constructor(@Inject(SQL_CLIENT) private readonly sql: SqlClient) {}

  async search(query: string): Promise<City[]> {
    const result = await this.sql.query<CityRow>(
      `select slug, name, country, timezone, currency, lat, lon, popular
       from cities candidate
       where (lookup_keys @> array[$2]::text[] or slug ilike $1
          or search_text ilike $1
          or name::text ilike $1)
         and (candidate.country<>'' and candidate.lat is not null and candidate.lon is not null
           or not exists(select 1 from cities canonical where canonical.slug<>candidate.slug
             and canonical.country<>'' and canonical.lat is not null and canonical.lon is not null
             and canonical.lookup_keys && candidate.lookup_keys))
       order by popular desc, slug asc
       limit 20`,
      [`%${query.trim()}%`, normalizeCityInput(query)],
    );
    return result.rows.map(mapCity);
  }

  async routeCities(values: string[]): Promise<Map<string, City>> {
    if (!values.length) return new Map();
    const { rows } = await this.sql.query<CityRow & { input: string }>(
      `select input.value as input, city.*
       from unnest($1::text[], $2::text[]) as input(value, lookup_key)
       cross join lateral (
         select slug, name, country, timezone, currency, lat, lon, popular
         from cities
         where slug=input.value or lookup_keys @> array[input.lookup_key]::text[]
         order by (country<>'' and lat is not null and lon is not null) desc,
                  (slug=input.value) desc, slug
         limit 1
       ) city`,
      [values, values.map(normalizeCityInput)],
    );
    return new Map(rows.map((row) => [row.input, mapCity(row)]));
  }

  async byCountry(country: string): Promise<City[]> {
    const result = await this.sql.query<CityRow>(
      `select slug, name, country, timezone, currency, lat, lon, popular
       from cities where country = $1 and lat is not null and lon is not null
       order by popular desc, slug limit 10`,
      [country],
    );
    return result.rows.map(mapCity);
  }

  async popular(): Promise<City[]> {
    const result = await this.sql.query<CityRow>(
      `select slug, name, country, timezone, currency, lat, lon, popular
       from cities
       where popular = true
       order by slug asc
       limit 24`,
    );
    return result.rows.map(mapCity);
  }

  async findBySlug(slug: string): Promise<City | null> {
    const result = await this.sql.query<CityRow>(
      `select slug, name, country, timezone, currency, lat, lon, popular
       from cities
       where slug = $1
       limit 1`,
      [slug],
    );
    return result.rows[0] ? mapCity(result.rows[0]) : null;
  }

  async findForPlanning(
    value: string,
    catalogLimit?: number,
    dateRange?: { start_date?: string; end_date?: string },
  ): Promise<CityPlanningData | null> {
    const result = await this.sql.query<CityRow>(
      `select slug, name, country, timezone, currency, lat, lon, popular
       from cities
       where lookup_keys @> array[$2]::text[] or slug = $1
          or lower(name->>'en') = lower($1)
          or lower(name->>'vi') = lower($1)
          or exists(select 1 from unnest(aliases) alias where lower(alias)=lower($1))
       order by (country<>'' and lat is not null and lon is not null) desc, case when slug = $1 then 0 else 1 end
       limit 1`,
      [value.trim(), normalizeCityInput(value)],
    );
    const row = result.rows[0];
    if (!row) return null;

    const [places, catalogPlaces, activities, events] = await Promise.all([
      this.sql.query<CityPlaceRow>(
        `select id::text, last_verified_at::text, lat, lon, google_place_id,
                contact_info->>'source_url' as source_url, current_name as name,
                type,
                category,
                normalized_address as address,
                tags,
                price_level::text as price_level,
                average_rating::double precision as rating,
                opening_hours,
                source
         from places
         where city_slug = $1
           and status = 'active'
           and superseded_by_place_id is null
         order by quality_score desc, popularity_score desc, current_name asc
         limit $2`,
        [row.slug, catalogLimit ?? 30],
      ),
      this.sql.query<CityPlaceRow>(
        `select id::text, last_verified_at::text, lat, lon, google_place_id,
                null::text as source_url, name,
                case
                  when category='cafe' then 'cafe'
                  when category in ('restaurant','food') then 'restaurant'
                  when category in ('hotel', 'homestay') then 'hotel'
                  else 'attraction'
                end as type,
                category,
                address,
                tags,
                price_level,
                null::double precision as rating,
                '{}'::jsonb as opening_hours,
                source
         from place_catalog
         where city_slug = $1
           and is_outdated = false
         order by quality_score desc, name asc
         limit $2`,
        [row.slug, catalogLimit ?? 30],
      ),
      this.sql.query<CityActivityRow>(
        `select activity_catalog.id::text, activity_catalog.last_verified_at::text,
                activity_catalog.title,
                linked_place.contact_info->>'source_url' as source_url,
                activity_catalog.category,
                activity_catalog.tags,
                activity_catalog.estimated_cost::double precision as estimated_cost,
                activity_catalog.currency,
                activity_catalog.duration_minutes,
                activity_catalog.source
         from activity_catalog
         left join places linked_place on linked_place.id = activity_catalog.place_id
         where activity_catalog.city_slug = $1 and not activity_catalog.is_outdated
         order by activity_catalog.quality_score desc, activity_catalog.popularity_score desc, activity_catalog.title asc
         limit $2`,
        [row.slug, catalogLimit ?? 30],
      ),
      dateRange?.start_date && dateRange.end_date
        ? this.sql.query<EventRow>(
            `select id::text,source,source_event_id,source_url,license_url,
                    title,city_slug,local_start_date::text,local_end_date::text,
                    timezone,status,observed_at::text,verified_at::text
             from event_occurrences
             where city_slug=$1 and status='scheduled'
               and local_start_date <= $3::date and local_end_date >= $2::date
               and verified_at <= now() and verified_at >= now()-interval '1 day'
             order by local_start_date,title,id limit $4`,
            [
              row.slug,
              dateRange.start_date,
              dateRange.end_date,
              catalogLimit ?? 30,
            ],
          )
        : Promise.resolve({ rows: [] as EventRow[] }),
    ]);

    return {
      ...mapCity(row),
      places: [...places.rows, ...catalogPlaces.rows].slice(
        0,
        catalogLimit ?? 40,
      ),
      activities: [
        ...activities.rows,
        ...events.rows.map((event): CityActivity => {
          const occurrenceId = `event:${event.id}`;
          return {
            id: occurrenceId,
            title: event.title,
            category: "event",
            tags: [`event_date:${event.local_start_date}`],
            estimated_cost: null,
            currency: row.currency,
            duration_minutes: null,
            source: event.source,
            source_url: event.source_url,
            last_verified_at: event.verified_at,
            event: {
              occurrence_id: occurrenceId,
              source_id: event.source_event_id,
              source_url: event.source_url,
              license_url: event.license_url,
              city_slug: event.city_slug,
              local_start_date: event.local_start_date,
              local_end_date: event.local_end_date,
              timezone: event.timezone,
              status: event.status,
              observed_at: event.observed_at,
              verified_at: event.verified_at,
            },
          };
        }),
      ],
    };
  }

  async remember(name: string): Promise<City> {
    const normalizedName = name.trim();
    const existingByName = await this.sql.query<CityRow>(
      `select slug, name, country, timezone, currency, lat, lon, popular
       from cities
       where lookup_keys @> array[$2]::text[] or slug = $1 or lower(name->>'en') = lower($1)
          or lower(name->>'vi') = lower($1)
          or exists(select 1 from unnest(aliases) alias where lower(alias)=lower($1))
       order by case when slug=$1 then 0 when country<>'' and lat is not null and lon is not null then 1 else 2 end, slug asc
       limit 3`,
      [normalizedName, normalizeCityInput(normalizedName)],
    );
    const identified = existingByName.rows.filter(
      (row) => row.country && row.lat != null && row.lon != null,
    );
    const exact = identified.find((row) => row.slug === normalizedName);
    if (exact) return mapCity(exact);
    if (identified.length === 1) return mapCity(identified[0]!);
    throw new BadRequestException({
      code: identified.length > 1 ? "CITY_AMBIGUOUS" : "CITY_UNRESOLVED",
      message:
        "Select a city with its country/region if the name is ambiguous.",
    });
  }
}

function mapCity(row: CityRow): City {
  return {
    slug: row.slug,
    name: row.name,
    country: row.country,
    timezone: row.timezone,
    currency: row.currency,
    lat: row.lat,
    lon: row.lon,
    popular: row.popular,
  };
}

export function normalizeCityInput(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}
