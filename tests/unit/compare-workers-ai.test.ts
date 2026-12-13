import { describe, expect, it, vi } from "vitest";
import {
  estimate,
  sample,
  sandboxBinding,
} from "../../scripts/compare-workers-ai.mts";
import { generationInput } from "../../apps/server/src/modules/itinerary/generation/generation-input";
import { planningCanaryCases } from "../../scripts/planning-canary-cases.mjs";

describe("isolated Workers AI comparison", () => {
  it("prices cached inputs separately and leaves missing usage unknown", () => {
    const model = "@cf/qwen/qwen3.8-27b";
    expect(
      estimate(model, {
        prompt_tokens: 1000000,
        completion_tokens: 1000000,
        prompt_tokens_details: { cached_tokens: 500000 },
      }),
    ).toBeCloseTo(3.45);
    expect(estimate(model, { prompt_tokens: 12 })).toBeNull();
    expect(
      estimate("unknown", { prompt_tokens: 10, completion_tokens: 3 }),
    ).toBeNull();
  });
  it("requires dedicated quota even if production credentials exist", () => {
    expect(() => sandboxBinding({ CLOUDFLARE_API_TOKEN: "unused" })).toThrow(
      "separately billed",
    );
  });

  it.each(["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/qwen/qwen3.8-27b"])(
    "sends the configured model and reports repeat visits for %s",
    async (model) => {
      const request = structuredClone(
        (await planningCanaryCases()).find((c) => c.id === "short-da-nang")!
          .request,
      );
      request.num_days = 1;
      const input = generationInput(request);
      const outputs = [
        { cities: ["Da Nang"], total_days: 1, day_plan: [] },
        {
          days: [
            {
              city: "Da Nang",
              activities: Array.from({ length: 2 }, () => ({
                kind: "visit",
                name: "Fixture Museum",
              })),
            },
          ],
        },
      ];
      const send = vi.fn(async () => {
        const content = JSON.stringify(outputs.shift());
        const result = model.includes("qwen")
          ? { choices: [{ finish_reason: "stop", message: { content } }] }
          : { response: content };
        return Response.json({
          success: true,
          result: { ...result, usage: { total_tokens: 10 } },
        });
      });
      const account = "f".repeat(32);
      const binding = sandboxBinding(
        {
          SANDBOX_CLOUDFLARE_ACCOUNT: account,
          SANDBOX_CLOUDFLARE_AI_TOKEN: "fixture",
          PLANNING_CANARY_DEDICATED_QUOTA: "true",
        },
        send,
      );
      const { summary } = await sample(model, binding, input);
      expect(summary).toMatchObject({
        completed: true,
        model,
        visits: 2,
        repeatVisits: 1,
        totalTokens: 20,
        estimatedUsd: null,
        unmeteredCalls: 2,
      });
      expect(send).toHaveBeenCalledWith(
        `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`,
        expect.objectContaining({ method: "POST" }),
      );
    },
  );
});
