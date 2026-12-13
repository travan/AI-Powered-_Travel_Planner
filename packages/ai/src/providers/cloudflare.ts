import {
  isWorkersAiQuota,
  isWorkersAiCapacity,
  PlanningGenerationError,
} from "./planning-generation-error.js";
import { generateDailyPlan } from "./daily-plan.js";
import { normalizeItinerary } from "../normalize-itinerary.js";
import { createHash } from "node:crypto";
import * as travelTypes from "@travel/types";
const { tripDayCount, countryDestinationReference } =
  (travelTypes as unknown as { default?: typeof travelTypes }).default ??
  travelTypes;
import {
  translationPrompt,
  TRANSLATION_SYSTEM,
} from "../prompts/translation.js";
import type {
  AiTokenUsage,
  Itinerary,
  ItineraryInput,
  ItineraryOverview,
} from "@travel/types";
import type {
  AIExecutionOptions,
  AIProvider,
  PreFetchedCityData,
} from "../provider.js";
import {
  buildDetailPrompt,
  buildNLPPrompt,
  buildOverviewPrompt,
  SYSTEM_PROMPT,
} from "../prompts/itinerary.js";

export type WorkersAIBinding = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
};

const QWEN_MODEL = "@cf/qwen/qwen3.8-27b";

export class CloudflareAIProvider implements AIProvider {
  private readonly usage: AiTokenUsage[] = [];
  constructor(
    private readonly ai: WorkersAIBinding,
    private readonly model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  ) {}

  translateTexts(texts: Record<string, string>, target: "en" | "vi") {
    return this.generate<Record<string, string>>(
      translationPrompt(texts, target),
      target,
      "translate",
      6000,
      TRANSLATION_SYSTEM,
    );
  }
  getUsage() {
    return [...this.usage];
  }

  generateOverview(
    input: ItineraryInput,
    cities: PreFetchedCityData[],
    options?: AIExecutionOptions,
  ) {
    // The daily planner generates its own outline. Structured requests already
    // specify the duration and route, so a separate model overview adds no input.
    const days = tripDayCount(input);
    if (input.planning && days >= 3 && !input.prompt_text?.trim()) {
      const names = cities.length
        ? cities.map((city) => city.city)
        : input.cities.map(
            (slug) =>
              countryDestinationReference(slug)?.names[
                input.locale === "vi" ? "vi" : "en"
              ] ?? slug,
          );
      return Promise.resolve<ItineraryOverview>({
        title: names.join(" → "),
        overview: "",
        cities: names,
        total_days: days,
        day_plan: [],
        estimated_budget: {
          min: 0,
          max: input.budget ?? 0,
          currency: input.currency,
        },
      });
    }
    return this.generate<ItineraryOverview>(
      buildOverviewPrompt(input, cities),
      input.locale,
      "overview",
      2500,
      undefined,
      undefined,
      false,
      options?.signal,
    );
  }

  generateDetail(
    input: ItineraryInput,
    overview: ItineraryOverview,
    cities: PreFetchedCityData[],
    options?: AIExecutionOptions,
  ) {
    let callNumber = 0;
    const detailCall = async <T>(
      prompt: string,
      maxTokens: number,
      schema?: Record<string, unknown>,
      system?: string,
    ) => {
      const key = String(++callNumber).padStart(3, "0");
      const fingerprint = createHash("sha256")
        .update(
          JSON.stringify({
            model: this.model,
            prompt,
            maxTokens,
            schema,
            system,
            locale: input.locale,
          }),
        )
        .digest("hex");
      const invoke = (signal?: AbortSignal) =>
        this.generate<T>(
          prompt,
          input.locale,
          "detail",
          maxTokens,
          system,
          schema,
          false,
          signal,
        );
      if (!options?.runCall) return invoke(options?.signal);
      const usageBefore = this.usage.length;
      const saved = await options.runCall(key, fingerprint, async (signal) => {
        const value = await invoke(signal);
        return { value, usage: this.usage.slice(usageBefore) };
      });
      // A replayed model response also restores its usage for job accounting.
      if (this.usage.length === usageBefore) this.usage.push(...saved.usage);
      return saved.value;
    };
    if (overview.total_days >= 3)
      return generateDailyPlan(
        input,
        overview,
        cities,
        (prompt, tokens, schema, system) =>
          detailCall<Record<string, unknown>>(prompt, tokens, schema, system),
        normalizeItinerary,
      );
    return detailCall<Itinerary>(
      buildDetailPrompt(input, overview, cities),
      7000,
    );
  }

  parseNaturalInput(text: string, locale: string) {
    return this.generate<Partial<ItineraryInput>>(buildNLPPrompt(text), locale);
  }

  async transcribeVideo(_videoUrl: string): Promise<string> {
    throw new Error(
      "Video transcription is not available with the Cloudflare text model",
    );
  }

  fillDay<T>(
    prompt: string,
    locale: string,
    maxTokens: number,
    schema: Record<string, unknown>,
  ) {
    return this.generate<T>(
      prompt,
      locale,
      "detail",
      maxTokens,
      undefined,
      schema,
    );
  }

  // The generation ledger must persist the provider response before JSON validation.
  supplementRaw(
    prompt: string,
    locale: string,
    schema: Record<string, unknown>,
  ) {
    return this.generate<{ response?: string | object }>(
      prompt,
      locale,
      "detail",
      6000,
      "Supply compact missing travel data. Follow the user's locale and constraints.",
      schema,
      true,
    );
  }

  private async generate<T>(
    prompt: string,
    locale: string,
    operation?: AiTokenUsage["operation"],
    maxTokens = 2000,
    system?: string,
    schema?: Record<string, unknown>,
    rawResponse = false,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted();
    const started = Date.now();
    const day = prompt.match(
      /^Write ONLY the detailed timeline for day (\d+)\//,
    )?.[1];
    const phase = day
      ? prompt.includes("Repair ONLY this day")
        ? "day_repair"
        : "day"
      : prompt.startsWith("Plan a geographically clustered")
        ? prompt.includes("Fix these outline problems")
          ? "outline_repair"
          : "outline"
        : operation;
    if (phase === "outline_repair" || phase === "day_repair") {
      const previous = this.usage.at(-1);
      if (previous?.outcome === "received") previous.outcome = "invalid_output";
    }
    const fullRepair = prompt.includes(
      "\nRepair the following quality issues once;",
    );
    const context = {
      phase: fullRepair ? "full_repair" : phase,
      day: day ? Number(day) : undefined,
    } as Pick<AiTokenUsage, "phase" | "day">;
    const isQwen = this.model === QWEN_MODEL;
    const output = (await this.ai
      .run(this.model, {
        messages: [
          {
            role: "system",
            content: `${system ?? SYSTEM_PROMPT(locale)}\nReturn only a valid JSON object, without markdown.`,
          },
          { role: "user", content: prompt },
        ],
        response_format: schema
          ? {
              type: "json_schema",
              json_schema: isQwen ? { name: "travel_plan", schema } : schema,
            }
          : { type: "json_object" },
        ...(isQwen
          ? {
              max_completion_tokens: maxTokens,
              chat_template_kwargs: { enable_thinking: false },
            }
          : { max_tokens: maxTokens }),
        temperature: 0.2,
      })
      .catch((error: unknown) => {
        if (operation)
          this.usage.push({
            operation,
            ...context,
            provider: "cloudflare",
            model: this.model,
            input_tokens: null,
            output_tokens: null,
            total_tokens: null,
            duration_ms: Date.now() - started,
            outcome: isWorkersAiQuota(error)
              ? "quota_rejected"
              : "provider_error",
          });
        if (isWorkersAiQuota(error))
          throw new PlanningGenerationError(
            "AI_QUOTA_EXHAUSTED",
            undefined,
            undefined,
            "cloudflare",
          );
        if (isWorkersAiCapacity(error))
          throw new PlanningGenerationError(
            "AI_RATE_LIMITED",
            undefined,
            undefined,
            "cloudflare",
          );
        const code = String((error as { code?: unknown })?.code ?? "");
        if (
          code === "4006" ||
          /\b4006\s*:/.test(
            String((error as { message?: unknown })?.message ?? ""),
          )
        )
          throw new PlanningGenerationError(
            "AI_UNAVAILABLE",
            undefined,
            undefined,
            "cloudflare",
          );
        if (["5007", "3042", "5028", "5035", "5016"].includes(code))
          throw new PlanningGenerationError(
            "AI_PROVIDER_CONFIGURATION_INVALID",
            undefined,
            undefined,
            "cloudflare",
          );
        const status = Number((error as { status?: unknown })?.status);
        if (
          [401, 403].includes(status) ||
          ["10000", "3023", "5018", "3041"].includes(code)
        )
          throw new PlanningGenerationError(
            "AI_AUTH_INVALID",
            undefined,
            undefined,
            "cloudflare",
          );
        throw error;
      })) as {
      response?: string | object;
      choices?: Array<{
        finish_reason: string;
        message: { content: string | null; refusal?: string | null };
      } | null>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    signal?.throwIfAborted();
    if (operation)
      this.usage.push({
        operation,
        ...context,
        provider: "cloudflare",
        model: this.model,
        input_tokens: output?.usage?.prompt_tokens ?? null,
        output_tokens: output?.usage?.completion_tokens ?? null,
        total_tokens: output?.usage?.total_tokens ?? null,
        duration_ms: Date.now() - started,
        outcome: "received",
      });
    const choice = output?.choices?.[0];
    const content =
      choice?.finish_reason === "stop" && !choice.message?.refusal
        ? choice.message?.content
        : undefined;
    const chatCompletion = Array.isArray(output?.choices);
    const response = chatCompletion ? content : output?.response;
    if (rawResponse)
      return (chatCompletion ? { response, usage: output?.usage } : output) as T;
    try {
      if (!response) throw new Error("Workers AI returned an empty response");
      const result =
        typeof response === "string" ? JSON.parse(response) : response;
      if (!result || typeof result !== "object" || Array.isArray(result))
        throw new Error("Workers AI returned invalid JSON");
      return result as T;
    } catch (error) {
      const usage = operation && this.usage.at(-1);
      if (usage) usage.outcome = "invalid_output";
      throw error;
    }
  }
}
