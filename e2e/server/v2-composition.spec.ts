import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

const { Client } = createRequire(`${process.cwd()}/apps/server/package.json`)(
  "pg",
);

test.skip(
  process.env.E2E_PLANNING_V2 !== "true",
  "Run with E2E_PLANNING_V2=true against an isolated local test database",
);
test.setTimeout(90_000);

test("V2 persists a model-composed itinerary and durable usage", async ({
  request,
}) => {
  const db = new Client({ connectionString: process.env.E2E_POSTGRES_URL });
  await db.connect();
  let userId: string | undefined;
  try {
    await db.query(
      `insert into cities(slug,name,country,timezone,currency,lat,lon,popular)
       values('tokyo','{"en":"Tokyo","vi":"Tokyo"}','JP','Asia/Tokyo','JPY',35.68,139.69,false)
       on conflict(slug) do nothing`,
    );
    await request.post("http://127.0.0.1:3349/scenario", {
      data: { mode: "learning-quality" },
    });
    const registration = await request.post("/api/auth/register", {
      data: {
        email: `v2-${randomUUID()}@test.invalid`,
        password: "Test-password-9x!",
        full_name: "V2 E2E",
      },
    });
    expect(registration.ok()).toBeTruthy();
    const account = await registration.json();
    userId = account.user.id;
    const headers = { Authorization: `Bearer ${account.session.access_token}` };
    const queued = await request.post("/api/itinerary/generate", {
      headers,
      data: {
        cities: ["tokyo"],
        city_names: ["Tokyo"],
        num_days: 1,
        currency: "USD",
        trip_style: "mixed",
        num_travelers: 1,
        force_refresh: true,
      },
    });
    expect(queued.ok(), await queued.text()).toBeTruthy();
    const { job_id: jobId } = await queued.json();
    expect(jobId).toBeTruthy();

    let job: any;
    await expect
      .poll(
        async () => {
          const response = await request.get(`/api/itinerary/jobs/${jobId}`, {
            headers,
          });
          job = await response.json();
          return job.status === "failed" ? job.error_code : job.status;
        },
        { timeout: 60_000, intervals: [200, 500, 1000] },
      )
      .toBe("complete");
    expect(job.pipeline_version).toBe(2);
    await expect
      .poll(
        async () => {
          job = await (
            await request.get(`/api/itinerary/jobs/${jobId}`, { headers })
          ).json();
          return job.usage_recorded;
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    expect(job.ai_usage).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          operation: "detail",
          provider: "ollama",
          output_tokens: 180,
        }),
      ]),
    );
    const saved = await request.get(`/api/itinerary/${job.itinerary_id}`, {
      headers,
    });
    expect(saved.ok()).toBeTruthy();
    const plan = (await saved.json()).itineraries[0];
    expect(
      plan.days[0].activities.some(
        (item: any) => item.name === "Tokyo venue 1",
      ),
    ).toBe(true);
    const recorded = await db.query(
      "select strategy,ai_days from planning_ai_attempts where job_id=$1",
      [jobId],
    );
    expect(recorded.rows).toEqual([
      expect.objectContaining({ strategy: "shared_ai_v2", ai_days: 1 }),
    ]);
  } finally {
    if (userId) {
      await db.query("delete from itineraries where user_id=$1", [userId]);
      await db.query("delete from users where id=$1", [userId]);
    }
    await db.end();
  }
});
