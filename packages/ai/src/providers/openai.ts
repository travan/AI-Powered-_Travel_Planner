import {
  translationPrompt,
  TRANSLATION_SYSTEM,
} from "../prompts/translation.js";
import type {
  ItineraryInput,
  ItineraryOverview,
  Itinerary,
  AiTokenUsage,
} from "@travel/types";
import type {
  AIExecutionOptions,
  AIProvider,
  PreFetchedCityData,
} from "../provider.js";
import {
  buildOverviewPrompt,
  buildDetailPrompt,
  buildNLPPrompt,
  SYSTEM_PROMPT,
} from "../prompts/itinerary.js";
import OpenAI from "openai";

type ChatCompletionRequest =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
    think?: boolean;
  };

export class OpenAIProvider implements AIProvider {
  private client: OpenAI;
  private model: string;
  private naturalInputModel: string;
  private maxTokens?: number;
  private disableThinking: boolean;
  private readonly usage: AiTokenUsage[] = [];

  async translateTexts(texts: Record<string, string>, target: "en" | "vi") {
    const response = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: TRANSLATION_SYSTEM },
        { role: "user", content: translationPrompt(texts, target) },
      ],
    });
    this.recordUsage(response, "translate");
    return JSON.parse(response.choices[0]?.message.content ?? "null") as Record<
      string,
      string
    >;
  }
  getUsage(): AiTokenUsage[] {
    return [...this.usage];
  }

  constructor(
    apiKey: string,
    model = "gpt-4o",
    options: {
      baseURL?: string;
      naturalInputModel?: string;
      maxTokens?: number;
      disableThinking?: boolean;
      timeoutMs?: number;
    } = {},
  ) {
    this.client = new OpenAI({
      apiKey,
      ...(options.baseURL ? { baseURL: options.baseURL } : {}),
      timeout: options.timeoutMs ?? 60_000,
      maxRetries: 0,
    });
    this.model = model;
    this.naturalInputModel = options.naturalInputModel ?? "gpt-4o-mini";
    this.maxTokens = options.maxTokens;
    this.disableThinking = options.disableThinking ?? false;
  }

  async generateOverview(
    input: ItineraryInput,
    cityData: PreFetchedCityData[],
    options?: AIExecutionOptions,
  ): Promise<ItineraryOverview> {
    const request: ChatCompletionRequest = {
      model: this.model,
      temperature: this.disableThinking ? 0.2 : 0.7,
      response_format: { type: "json_object" },
      stream: false,
      ...(this.maxTokens ? { max_tokens: this.maxTokens } : {}),
      ...(this.disableThinking ? { think: false } : {}),
      messages: [
        { role: "system", content: SYSTEM_PROMPT(input.locale) },
        { role: "user", content: buildOverviewPrompt(input, cityData) },
      ],
    };
    const response = await this.client.chat.completions.create(request, {
      signal: options?.signal,
    });
    this.recordUsage(response, "overview");

    const content = response.choices[0]?.message.content;
    if (!content) throw new Error("OpenAI returned empty overview response");
    return JSON.parse(content) as ItineraryOverview;
  }

  async generateDetail(
    input: ItineraryInput,
    overview: ItineraryOverview,
    cityData: PreFetchedCityData[],
    options?: AIExecutionOptions,
  ): Promise<Itinerary> {
    const request: ChatCompletionRequest = {
      model: this.model,
      temperature: this.disableThinking ? 0.2 : 0.7,
      response_format: { type: "json_object" },
      stream: false,
      ...(this.maxTokens ? { max_tokens: this.maxTokens } : {}),
      ...(this.disableThinking ? { think: false } : {}),
      messages: [
        { role: "system", content: SYSTEM_PROMPT(input.locale) },
        { role: "user", content: buildDetailPrompt(input, overview, cityData) },
      ],
    };
    const response = await this.client.chat.completions.create(request, {
      signal: options?.signal,
    });
    this.recordUsage(response, "detail");

    const content = response.choices[0]?.message.content;
    if (!content) throw new Error("OpenAI returned empty detail response");
    return JSON.parse(content) as Itinerary;
  }

  async transcribeVideo(videoUrl: string): Promise<string> {
    // Use GPT-4o vision/audio for video content extraction
    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Extract all travel-related information (place names, tips, food recommendations, prices) from this video: ${videoUrl}. Return as structured text.`,
            },
          ],
        },
      ],
    });

    return response.choices[0]?.message.content ?? "";
  }

  async parseNaturalInput(
    text: string,
    locale: string,
  ): Promise<Partial<ItineraryInput>> {
    const response = await this.client.chat.completions.create({
      model: this.naturalInputModel,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT(locale) },
        { role: "user", content: buildNLPPrompt(text) },
      ],
    });

    const content = response.choices[0]?.message.content;
    if (!content) return {};
    return JSON.parse(content) as Partial<ItineraryInput>;
  }

  private recordUsage(
    response: OpenAI.Chat.Completions.ChatCompletion,
    operation: AiTokenUsage["operation"],
  ): void {
    const input = response.usage?.prompt_tokens ?? null;
    const output = response.usage?.completion_tokens ?? null;
    this.usage.push({
      operation,
      provider: "openai",
      model: response.model || this.model,
      input_tokens: input,
      output_tokens: output,
      total_tokens:
        response.usage?.total_tokens ??
        (input !== null && output !== null ? input + output : null),
    });
  }
}
