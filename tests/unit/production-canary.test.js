import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyCanaryResult,
  runProductionCanary,
  validateCanaryPlan,
} from "../../scripts/check-production-generation.mjs";
import { canarySession } from "../../scripts/production-canary-auth.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

afterEach(() => vi.unstubAllEnvs());
describe("production generation gate", () => {
  it.each([
    [1, true, true],
    [2, true, false],
    [1, false, false],
  ])(
    "validates the V1 production route and recorded model output (%i, %s)",
    async (actualPipeline, modelUsed, succeeds) => {
      vi.stubEnv("PLANNING_CANARY_EMAIL", "ci@example.test");
      vi.stubEnv("PLANNING_CANARY_PASSWORD", "test-password");
      const directory = await fs.mkdtemp(
        path.join(os.tmpdir(), "planning-v1-test-"),
      );
      const requestFixture = {
        cities: ["da-nang"],
        num_days: 1,
        currency: "VND",
        planning: {
          journey: { origin: { label: "Ha Noi" }, return_to_origin: false },
        },
      };
      const plan = {
        days: [
          {
            day_number: 1,
            date: "2027-01-01",
            city: "Da Nang",
            city_slug: "da-nang",
            destination_slug: "da-nang",
            activities: [],
          },
        ],
        currency: "VND",
        total_cost: 0,
        issues: [],
        budget_breakdown: {
          complete: true,
          missing_items: [],
          total: 0,
          accommodation: 0,
          food: 0,
          activities: 0,
          transport: 0,
          contingency: 0,
          items: [
            {
              id: "transport",
              category: "transport",
              label: "Transport",
              amount: 0,
            },
          ],
        },
        transport_summary: [
          {
            id: "transport",
            from: "Ha Noi",
            to: "Da Nang",
            price: { amount: 0 },
          },
        ],
      };
      const submitted = [];
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      const request = async (url, init = {}) => {
        const pathname = new URL(url).pathname;
        if (pathname === "/health")
          return new Response(
            JSON.stringify({
              deploy_commit: "candidate",
              planning_pipeline: { v2_percent: 0, queue_bound: true },
            }),
          );
        if (pathname === "/api/auth/session")
          return new Response(
            JSON.stringify({
              user: { id: "ci" },
              session: { access_token: "private" },
            }),
          );
        if (pathname === "/api/itinerary/generate") {
          submitted.push(init);
          return new Response(JSON.stringify({ job_id: "v1-job" }));
        }
        if (pathname === "/api/itinerary/jobs/v1-job")
          return new Response(
            JSON.stringify({
              status: "complete",
              pipeline_version: actualPipeline,
              usage_recorded: true,
              itinerary_id: "plan",
              provider: "cloudflare",
              model: "test-model",
              ai_usage: modelUsed
                ? [
                    {
                      provider: "cloudflare",
                      model: "test-model",
                      output_tokens: 25,
                      input_tokens: 100,
                    },
                  ]
                : [],
            }),
          );
        if (pathname === "/api/itinerary/plan")
          return new Response(JSON.stringify({ itineraries: [plan] }));
        throw new Error(`Unexpected path ${pathname}`);
      };
      try {
        const run = runProductionCanary({
          base: "https://example.test",
          commit: "candidate",
          runId: "v1-test",
          mode: "v1",
          request,
          sleep: async () => {},
          output: directory,
          testCases: [
            { id: "da-nang", promoted: true, request: requestFixture },
          ],
        });
        if (succeeds)
          await expect(run).resolves.toMatchObject([
            { status: "complete", pipeline_actual: 1 },
          ]);
        else await expect(run).rejects.toThrow("V1 production gate failed");
        expect(submitted).toHaveLength(1);
        expect(submitted[0].headers["X-Planning-Pipeline"]).toBeUndefined();
        const report = JSON.parse(
          await fs.readFile(path.join(directory, "v1.json"), "utf8"),
        );
        expect(report.cases[0].pipeline).toBe(1);
        if (!succeeds) expect(report.cases[0].status).toBe("failed");
      } finally {
        log.mockRestore();
        await fs.rm(directory, { recursive: true, force: true });
      }
    },
  );
  it.each([undefined, { amount: 1, currency: "VND" }, { amount: 100, currency: "USD" }])("rejects an over-budget success without an accurate warning (%j)", (params) => {
    expect(() => validateCanaryPlan({
      days: [], currency: "VND", total_cost: 200,
      issues: params ? [{ code: "OVER_BUDGET", severity: "warning", params }] : [],
    }, { num_days: 0, currency: "VND", budget: 100 })).toThrow("Over-budget plan is missing an accurate warning");
  });

  it.each([[false, false], [true, false], [false, true]])("runs exactly six fresh jobs and validates budget disclosure (overBudget=%s, partial=%s)", async (overBudget, partial) => {
    vi.stubEnv("PLANNING_CANARY_EMAIL", "ci@example.test");
    vi.stubEnv("PLANNING_CANARY_PASSWORD", "test-password");
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "planning-canary-test-"),
    );
    const jobs = new Map();
    const submitted = [];
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const request = vi.fn(async (url, init = {}) => {
      const pathname = new URL(url).pathname;
      let result;
      if (pathname === "/health")
        result = {
          deploy_commit: "candidate",
          planning_pipeline: { v2_percent: 0, queue_bound: true },
        };
      else if (pathname === "/api/auth/session")
        result = {
          user: { id: "ci-user" },
          session: { access_token: "never-report-this-token" },
        };
      else if (pathname === "/api/itinerary/generate") {
        const pipeline = Number(init.headers["X-Planning-Pipeline"].slice(1));
        const input = JSON.parse(init.body);
        expect(input.force_refresh).toBe(true);
        const id = `job-${submitted.length}`;
        jobs.set(id, { pipeline, input });
        submitted.push({ pipeline, key: init.headers["Idempotency-Key"] });
        result = { job_id: id };
      } else if (pathname.startsWith("/api/itinerary/jobs/")) {
        const id = pathname.split("/").at(-1);
        const { pipeline } = jobs.get(id);
        result = {
          id,
          status: pipeline === 2 ? "complete" : "failed",
          error_code: pipeline === 1 ? "AI_DAY_INVALID" : null,
          itinerary_id: id,
          pipeline_version: pipeline,
          usage_recorded: true,
          provider: "cloudflare",
          model: "test",
          ai_usage: [
            {
              provider: "cloudflare",
              model: "test",
              input_tokens: 10,
              output_tokens: 20,
            },
          ],
        };
      } else {
        const { input } = jobs.get(pathname.split("/").at(-1));
        const catalog = {
          kl: { country: "MY" },
          sg: { country: "SG" },
          dn: { country: "VN" },
        };
        const days = Array.from({ length: input.num_days }, (_, index) => {
          const stop =
            input.cities[
              Math.floor((index * input.cities.length) / input.num_days)
            ];
          const slug =
            stop === "country-my" ? "kl" : stop === "country-sg" ? "sg" : "dn";
          return {
            day_number: index + 1,
            date: `2027-01-${String(index + 1).padStart(2, "0")}`,
            destination_slug: stop,
            city_slug: slug,
            city: slug,
            activities: [
              {
                kind: "meal",
                meal_slot: "breakfast",
                name: "Breakfast",
                description: "A proposed meal",
                time: "08:00",
                duration_minutes: 30,
                price: { amount: 10000 },
              },
              {
                kind: "visit",
                name: `Venue ${index}`,
                description: "A proposed visit",
                time: "10:00",
                duration_minutes: 60,
                price: { amount: 10000 },
              },
              {
                kind: "meal",
                meal_slot: "lunch",
                name: "Lunch",
                description: "A proposed meal",
                time: "12:00",
                duration_minutes: 30,
                price: { amount: 10000 },
              },
              {
                kind: "meal",
                meal_slot: "dinner",
                name: "Dinner",
                description: "A proposed meal",
                time: "18:00",
                duration_minutes: 30,
                price: { amount: 10000 },
              },
            ],
          };
        });
        const stops = [
          "Hà Nội",
          ...input.cities.map(
            (stop) => days.find((day) => day.destination_slug === stop).city,
          ),
          "Hà Nội",
        ];
        const total = overBudget ? input.budget + 1000000 : 1000000;
        result = {
          itineraries: [
            {
              days,
              city_catalog: catalog,
              currency: "VND",
              total_cost: total,
              issues: overBudget ? [{ code: "OVER_BUDGET", severity: "warning", params: { amount: 1000000, currency: "VND" } }] : [],
              budget_breakdown: {
                complete: true,
                total,
                accommodation: total - 500000,
                food: 300000,
                activities: 100000,
                transport: 100000,
                contingency: 0,
                items: Object.entries({ accommodation: total - 500000, food: 300000, activities: 100000, transport: 100000, contingency: 0 }).map(([category, amount]) => ({id: category, category, label: category, amount})),
              },
              transport_summary: stops.slice(1).map((to, index) => ({
                from: stops[index],
                to,
                price: { amount: 50000 },
              })),
            },
          ],
        };
      }
      if (partial && result?.itineraries) {
        const plan = result.itineraries[0];
        plan.total_cost = 0;
        plan.issues = [{ code: "BUDGET_INCOMPLETE", severity: "warning" }];
        const breakdown = plan.budget_breakdown;
        breakdown.complete = false;
        breakdown.total = 0;
        for (const item of breakdown.items) {
          item.amount = item.category === "contingency" ? 0 : null;
          breakdown[item.category] = 0;
        }
        breakdown.missing_items = breakdown.items
          .filter((item) => item.amount === null)
          .map((item) => item.label);
        for (const activity of plan.days.flatMap((day) => day.activities))
          activity.price.amount = null;
        for (const leg of plan.transport_summary) leg.price.amount = null;
      }
      return new Response(JSON.stringify(result));
    });
    try {
      const rows = await runProductionCanary({
        base: "https://example.test",
        commit: "candidate",
        runId: "unit-run",
        request,
        output: directory,
        sleep: async () => {},
      });
      expect(submitted.map(({ pipeline }) => pipeline)).toEqual([
        2, 2, 2, 1, 1, 1,
      ]);
      expect(new Set(submitted.map(({ key }) => key)).size).toBe(6);
      expect(
        rows
          .filter((row) => row.pipeline === 2)
          .every((row) => row.status === "complete"),
      ).toBe(true);
      expect(rows.filter(row => row.pipeline === 2).every(row => row.budget_complete === !partial)).toBe(true);
      if (partial) expect(rows.filter(row => row.pipeline === 2).every(row => row.priced_subtotal === 0 && row.missing_price_count > 0)).toBe(true);
      expect(
        rows
          .filter((row) => row.pipeline === 1)
          .every((row) => row.status === "failed"),
      ).toBe(true);
      expect(
        await fs.readFile(path.join(directory, "compare.json"), "utf8"),
      ).not.toContain("never-report-this-token");
    } finally {
      log.mockRestore();
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
  it("stops a failed V2 gate before spending calls on remaining cases", async () => {
    vi.stubEnv("PLANNING_CANARY_EMAIL", "ci@example.test");
    vi.stubEnv("PLANNING_CANARY_PASSWORD", "test-password");
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "planning-stop-"),
    );
    let submitted = 0;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const request = async (url) => {
      const pathname = new URL(url).pathname;
      const result =
        pathname === "/health"
          ? {
              deploy_commit: "candidate",
              planning_pipeline: { v2_percent: 0, queue_bound: true },
            }
          : pathname === "/api/auth/session"
            ? {
                user: { id: "ci" },
                session: { access_token: "private" },
              }
            : pathname === "/api/itinerary/generate"
              ? (++submitted, { job_id: "failed-job" })
              : {
                  status: "failed",
                  error_code: "LOCATION_LOOKUP_UNAVAILABLE",
                  pipeline_version: 2,
                  usage_recorded: true,
                  ai_usage: [{ provider: "cloudflare", model: "test" }],
                };
      return new Response(JSON.stringify(result));
    };
    try {
      await expect(
        runProductionCanary({
          base: "https://example.test",
          commit: "candidate",
          runId: "stop-run",
          request,
          output: directory,
        }),
      ).rejects.toThrow("stop before spending");
      expect(submitted).toBe(1);
      const report = JSON.parse(
        await fs.readFile(path.join(directory, "compare.json"), "utf8"),
      );
      expect(report.cases[0]).toMatchObject({
        job_id: "failed-job",
        status: "failed",
        error_code: "LOCATION_LOOKUP_UNAVAILABLE",
      });
    } finally {
      log.mockRestore();
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
  it("never accepts AI/system failure or malformed success as business rejection", () => {
    const test = { allowConstraintFailure: true };
    expect(
      classifyCanaryResult(test, {
        status: "failed",
        error_code: "AI_DAY_INVALID",
      }),
    ).toBe("failed");
    expect(
      classifyCanaryResult(test, { status: "complete" }, "wrong country"),
    ).toBe("invalid_success");
    expect(
      classifyCanaryResult(test, {
        status: "failed",
        error_code: "PLANNING_BUDGET_UNSATISFIABLE",
        error_params: { reason: "group_total_exceeds_budget" },
      }),
    ).toBe("constraint_rejected");
    expect(
      classifyCanaryResult(
        { allowConstraintFailure: false },
        {
          status: "failed",
          error_code: "PLANNING_BUDGET_UNSATISFIABLE",
          error_params: { reason: "group_total_exceeds_budget" },
        },
      ),
    ).toBe("failed");
    expect(() => validateCanaryPlan({ days: [] }, { num_days: 10 })).toThrow();
  });
  it("uses the actual nested native session contract without leaking the token", async () => {
    vi.stubEnv("PLANNING_CANARY_EMAIL", "ci@example.test");
    vi.stubEnv("PLANNING_CANARY_PASSWORD", "test-password");
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: { id: "ci-user" },
            session: {
              access_token: "private-token",
              refresh_token: "private-refresh",
            },
          }),
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "job" })));
    const session = await canarySession("https://example.test", { request });
    expect(session.userId).toBe("ci-user");
    expect(await session.json("/api/itinerary/jobs/job")).toEqual({
      id: "job",
    });
    expect(request.mock.calls[1][1].headers.Authorization).toBe(
      "Bearer private-token",
    );
    expect(JSON.stringify(session)).not.toContain("private-token");
  });
});
