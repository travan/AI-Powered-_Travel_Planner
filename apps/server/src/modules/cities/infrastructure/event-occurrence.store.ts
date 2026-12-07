import { Inject, Injectable } from "@nestjs/common";
import {
  SQL_CLIENT,
  type SqlClient,
} from "../../../database/database.tokens.js";
import type { EventObservation } from "../domain/event-source.js";

const isoDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

export function validEventObservation(value: EventObservation): boolean {
  const observed = Date.parse(value.observed_at);
  const checked = Date.parse(value.verified_at);
  return (
    value.source.length > 0 &&
    value.source_event_id.length > 0 &&
    value.title.trim().length >= 4 &&
    value.title.length <= 180 &&
    value.city_slug.length > 0 &&
    /^https:\/\//.test(value.source_url) &&
    /^https:\/\//.test(value.license_url) &&
    isoDate(value.local_start_date) &&
    isoDate(value.local_end_date) &&
    value.local_start_date <= value.local_end_date &&
    !!value.timezone &&
    ["scheduled", "cancelled", "postponed"].includes(value.status) &&
    Number.isFinite(observed) &&
    Number.isFinite(checked) &&
    checked <= observed
  );
}

@Injectable()
export class EventOccurrenceStore {
  constructor(@Inject(SQL_CLIENT) private readonly sql: SqlClient) {}

  async upsert(observations: EventObservation[]): Promise<number> {
    const valid = observations.filter(validEventObservation);
    if (!valid.length) return 0;
    const { rows } = await this.sql.query<{ id: string }>(
      `insert into event_occurrences
         (source,source_event_id,source_url,license_url,title,city_slug,
          local_start_date,local_end_date,timezone,starts_at,ends_at,status,
          observed_at,verified_at)
       select item.source,item.source_event_id,item.source_url,item.license_url,
         item.title,item.city_slug,item.local_start_date::date,
         item.local_end_date::date,item.timezone,item.starts_at::timestamptz,
         item.ends_at::timestamptz,item.status,item.observed_at::timestamptz,
         item.verified_at::timestamptz
       from jsonb_to_recordset($1::jsonb) as item(
         source text,source_event_id text,source_url text,license_url text,
         title text,city_slug text,local_start_date text,local_end_date text,
         timezone text,starts_at text,ends_at text,status text,
         observed_at text,verified_at text)
       on conflict(source,source_event_id,city_slug,local_start_date)
       do update set source_url=excluded.source_url,
         license_url=excluded.license_url,title=excluded.title,
         local_end_date=excluded.local_end_date,timezone=excluded.timezone,
         starts_at=excluded.starts_at,ends_at=excluded.ends_at,
         status=excluded.status,observed_at=excluded.observed_at,
         verified_at=excluded.verified_at,updated_at=now()
       where event_occurrences.observed_at <= excluded.observed_at
       returning id::text`,
      [JSON.stringify(valid)],
    );
    return rows.length;
  }
}
