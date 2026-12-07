import { afterEach, describe, expect, it, vi } from "vitest";
import { pipelineOverride } from "../../../../../../apps/server/src/modules/itinerary/journey/pipeline-selection";
import {
  budgetErrorParams,
  validationErrorParams,
} from "../../../../../../apps/server/src/modules/itinerary/journey/planning-job-error";
import { JourneyService } from "../../../../../../apps/server/src/modules/itinerary/journey/journey.service";
import { malaysiaSingaporeRequest } from "../../../../fixtures/malaysia-singapore-request";
import { workerRequestContext } from "../../../../../../apps/server/src/cloudflare/request-context";

afterEach(() => vi.unstubAllEnvs());
describe("production canary authorization", () => {
  it("admits production V2 jobs through the durable generation store", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RUNTIME_TARGET", "cloudflare");
    vi.stubEnv("PLANNING_V2_PERCENT", "100");
    const admit = vi.fn().mockResolvedValue("v2-job");
    const queue = { send: vi.fn().mockResolvedValue(undefined) };
    const service = new JourneyService(
      {} as never,
      {} as never,
      {} as never,
      { admit } as never,
    );
    const request = malaysiaSingaporeRequest();
    const result = await workerRequestContext.run(
      { pool: {} as never, queue },
      () => service.enqueue("user", request),
    );
    expect(admit).toHaveBeenCalledWith("user", request, undefined);
    expect(queue.send).toHaveBeenCalledWith({ jobId: "v2-job" });
    expect(result.job_id).toBe("v2-job");
  });

  it("allows the authorized V2 canary while general rollout is zero", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RUNTIME_TARGET", "cloudflare");
    vi.stubEnv("PLANNING_V2_PERCENT", "0");
    vi.stubEnv("PLANNING_CANARY_USER_IDS", "canary-user");
    const admit = vi.fn().mockResolvedValue("canary-job");
    const service = new JourneyService(
      {} as never,
      {} as never,
      {} as never,
      { admit } as never,
    );
    await workerRequestContext.run(
      { pool: {} as never, queue: { send: vi.fn().mockResolvedValue(undefined) } },
      () =>
        service.enqueue(
          "canary-user",
          malaysiaSingaporeRequest(),
          undefined,
          "v2",
        ),
    );
    expect(admit).toHaveBeenCalledOnce();
  });

  it("composes V2 through the model planner and stores day-phase usage", async () => {
    const day = {
      day_number: 1,
      city: "Da Nang",
      activities: [{ name: "Museum", evidence: { source: "ai_suggestion" } }],
    };
    const job = {
      id: "a0000000-0000-4000-8000-000000000001",
      user_id: "user",
      kind: "generate",
      pipeline_version: 2,
      generation_id: "generation",
      claim_token: "claim",
      attempts: 1,
      payload: { dto: malaysiaSingaporeRequest() },
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [job] })
      .mockResolvedValue({ rows: [] });
    const generate = vi.fn(async ({ onUsage }) => {
      onUsage({
        operation: "detail",
        phase: "day",
        provider: "cloudflare",
        model: "test-model",
        input_tokens: 100,
        output_tokens: 50,
        total_tokens: 150,
        outcome: "received",
      });
      return {
        status: "cached" as const,
        itinerary_id: "itinerary",
        cache_hit: false,
        result: { days: [day] },
      };
    });
    const service = new JourneyService(
      { query },
      { generate } as never,
      {} as never,
      { checkpoint: vi.fn().mockResolvedValue(undefined) } as never,
    );
    await service.processNextJob(job.id);
    expect(generate).toHaveBeenCalledOnce();
    expect(generate.mock.calls[0]?.[0]).toMatchObject({
      userId: "user",
      catalogJob: { id: job.id, claimToken: "claim" },
    });
    const usageWrite = query.mock.calls.find(([sql]) =>
      String(sql).includes("insert into planning_ai_attempts"),
    );
    expect(usageWrite?.[1]?.[3]).toBe("shared_ai_v2");
    expect(JSON.parse(usageWrite?.[1]?.[7])).toEqual([
      expect.objectContaining({
        phase: "day",
        stage: "day",
        output_tokens: 50,
        outcome: "received",
      }),
    ]);
  });

  it("keeps only safe estimate amounts and route diagnostics", () => {
    expect(
      budgetErrorParams({
        estimated_total: 16170000,
        budget_total: 10000075,
        currency: "VND",
        raw: "private",
      }),
    ).toEqual({
      estimated_total: 16170000,
      budget_total: 10000075,
      currency: "VND",
    });
    expect(
      validationErrorParams({
        issue_1_code: "JOURNEY_LEG_MISSING",
        issue_1_slot: "day",
      }),
    ).toEqual({ issue_1_code: "JOURNEY_LEG_MISSING", issue_1_slot: "day" });
  });
  it("expires admitted V2 jobs even while the general rollout is zero", async () => {
    vi.stubEnv("PLANNING_V2_PERCENT", "0");
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const service = new JourneyService({ query }, {} as never, {} as never);
    await service.expireJobs();
    expect(
      query.mock.calls.some(
        ([sql]) =>
          sql.includes("pipeline_version=2") &&
          sql.includes("deadline_at<=now()"),
      ),
    ).toBe(true);
  });
  it("does not resume an exhausted V2 ticket even after the reset time has passed", async () => {
    const resume = vi.fn();
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          pipeline_version: 2,
          error_code: "AI_QUOTA_EXHAUSTED",
          error_params: { retry_at: "2020-01-01T00:00:00Z" },
          payload: { dto: {} },
        },
      ],
    });
    const service = new JourneyService(
      { query },
      {} as never,
      {} as never,
      { resume } as never,
    );
    await expect(service.retryJob("user", "job")).rejects.toMatchObject({
      response: { code: "AI_QUOTA_EXHAUSTED" },
    });
    expect(resume).not.toHaveBeenCalled();
  });
  it("requires an explicit authenticated user ID allowlist, even for v1", () => {
    vi.stubEnv("PLANNING_CANARY_USER_IDS", "test-user");
    expect(pipelineOverride("test-user", "v2")).toBe(2);
    expect(pipelineOverride("test-user", "v1")).toBe(1);
    expect(pipelineOverride("normal-user")).toBeUndefined();
    expect(() => pipelineOverride("normal-user", "v2")).toThrow();
    expect(() => pipelineOverride("normal-user", "v1")).toThrow();
    expect(() => pipelineOverride("test-user", "invalid")).toThrow();
  });
  it("retains safe V2 day diagnostics in polling", async () => {
    const service = new JourneyService(
      {
        query: vi.fn().mockResolvedValue({
          rows: [
            {
              id: "job",
              status: "failed",
              error_code: "PLANNING_DATA_INSUFFICIENT",
              error_params: {
                reason: "schedule_constraints_unsatisfied",
                day: 6,
                issue_1_code: "SCHEDULE_CONFLICT",
                issue_1_slot: "day",
                raw: "private",
              },
            },
          ],
        }),
      },
      {} as never,
      {} as never,
    );
    const result = await service.getJob("user", "job");
    expect(result.error_params).toEqual({
      reason: "schedule_constraints_unsatisfied",
      day: 6,
      issue_1_code: "SCHEDULE_CONFLICT",
      issue_1_slot: "day",
    });
  });
  it("publishes bounded validation identifiers, never arbitrary model data", () => {
    expect(
      validationErrorParams({
        day: 10,
        issue_1_code: "DAY_ENTRY_INCOMPLETE",
        issue_1_slot: "return",
        issue_2_code: "secret response",
        issue_2_slot: "return",
        issue_3_code: "PLACE_NAME_UNSPECIFIC",
        issue_3_slot: "day",
        raw: "private",
        issue_6_code: "DAY_PRICE_INVALID",
        issue_6_slot: "breakfast",
      }),
    ).toEqual({
      day: 10,
      issue_1_code: "DAY_ENTRY_INCOMPLETE",
      issue_1_slot: "return",
      issue_3_code: "PLACE_NAME_UNSPECIFIC",
      issue_3_slot: "day",
    });
  });
});
