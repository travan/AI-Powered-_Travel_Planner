import { afterEach, describe, expect, it, vi } from "vitest";
import { ItineraryService } from "../../../../../../apps/server/src/modules/itinerary/application/itinerary.service";
import type { ItineraryRepository } from "../../../../../../apps/server/src/modules/itinerary/domain/itinerary.repository";
import type { CitiesService } from "../../../../../../apps/server/src/modules/cities/application/cities.service";
import { createRequire } from "node:module";
import { createPlanningCriteria } from "../../../../../../packages/types/src/journey";
import { workerRequestContext } from "../../../../../../apps/server/src/cloudflare/request-context";

const { BadRequestException, ServiceUnavailableException } = createRequire(
  new URL("../../../../../../apps/server/package.json", import.meta.url),
)("@nestjs/common");
afterEach(() => vi.unstubAllEnvs());

function createRepository(
  saveAsTrip: ItineraryRepository["saveAsTrip"],
): ItineraryRepository {
  return {
    findVisible: vi.fn(),
    findForTrip: vi.fn(),
    findReusable: vi.fn().mockResolvedValue(null),
    createComplete: vi.fn(),
    recordFailure: vi.fn(),
    saveAsTrip,
  };
}

function createCitiesService(): CitiesService {
  return {
    remember: vi.fn(async (name: string) => ({
      slug: name.toLowerCase().replace(/\s+/g, "-"),
      name: { en: name },
      country: "",
      timezone: "",
      currency: "",
      lat: null,
      lon: null,
      popular: false,
    })),
    findForPlanning: vi.fn().mockResolvedValue(null),
    findForPlanningEnriched: vi.fn().mockResolvedValue(null),
  } as unknown as CitiesService;
}

it("looks up every selected destination even if display names are incomplete", async () => {
  const cities = createCitiesService();
  const lookupError = new Error("stop after the second lookup");
  const lookup = vi.mocked(cities.remember);
  lookup
    .mockImplementationOnce(createCitiesService().remember)
    .mockRejectedValueOnce(lookupError);
  const service = new ItineraryService(createRepository(vi.fn()), cities);
  await expect(
    service.generate({
      userId: "user-1",
      dto: {
        cities: ["busan", "seoul"],
        city_names: ["Busan"],
        num_days: 10,
        currency: "VND",
        trip_style: "mixed",
        num_travelers: 2,
      },
    }),
  ).rejects.toBe(lookupError);
  expect(lookup).toHaveBeenNthCalledWith(1, "Busan", "busan");
  expect(lookup).toHaveBeenNthCalledWith(2, "seoul", "seoul");
});

it.each([
  new ServiceUnavailableException(),
  new BadRequestException({ code: "CITY_UNRESOLVED" }),
])(
  "sends a restored destination to Workers AI when city lookup fails",
  async (lookupError) => {
    vi.stubEnv("AI_PROVIDER", "cloudflare");
    const cities = createCitiesService();
    vi.mocked(cities.remember).mockRejectedValue(lookupError);
    const planning = createPlanningCriteria();
    planning.journey.origin = { label: "Hà Nội", source: "manual" };
    planning.journey.destinations = ["seoul"];
    const stop = new Error("stop at the first AI call");
    const run = vi.fn().mockRejectedValue(stop);
    const service = new ItineraryService(createRepository(vi.fn()), cities);

    await expect(
      workerRequestContext.run({ pool: {} as never, ai: { run } }, () =>
        service.generate({
          userId: "user-1",
          dto: {
            cities: ["seoul"],
            city_names: ["Seoul"],
            num_days: 3,
            planning,
            currency: "VND",
            trip_style: "mixed",
            num_travelers: 2,
          },
          catalogJob: {
            id: "job-1",
            progress: { days: [] },
            save: vi.fn(),
            templates: vi.fn().mockResolvedValue([]),
            usage: vi.fn(),
          },
        }),
      ),
    ).resolves.toMatchObject({ status: "unsupported", code: "AI_UNAVAILABLE" });
    expect(run).toHaveBeenCalled();
    expect(JSON.stringify(run.mock.calls[0])).toContain("Seoul");
  },
);

it("sends an explicit country destination to itinerary generation without a city lookup", async () => {
  vi.stubEnv("AI_PROVIDER", "cloudflare");
  const cities = createCitiesService();
  const planning = createPlanningCriteria();
  planning.journey.origin = { label: "Hà Nội", source: "manual" };
  planning.journey.destinations = ["country-sg"];
  const stop = new Error("stop at the first AI call");
  const run = vi.fn().mockRejectedValue(stop);
  const service = new ItineraryService(createRepository(vi.fn()), cities);

  await expect(
    workerRequestContext.run({ pool: {} as never, ai: { run } }, () =>
      service.generate({
        userId: "user-1",
        dto: {
          cities: ["country-sg"],
          city_names: ["Singapore"],
          num_days: 3,
          planning,
          destination_refs: [
            {
              id: "country-sg",
              name: "Singapore",
              country: "SG",
              kind: "country",
            },
          ],
          currency: "VND",
          trip_style: "mixed",
          num_travelers: 2,
        },
        catalogJob: {
          id: "job-1",
          progress: { days: [] },
          save: vi.fn(),
          templates: vi.fn().mockResolvedValue([]),
          usage: vi.fn(),
        },
      }),
    ),
  ).resolves.toMatchObject({ status: "unsupported", code: "AI_UNAVAILABLE" });
  expect(cities.remember).not.toHaveBeenCalled();
  expect(run).toHaveBeenCalled();
  expect(JSON.stringify(run.mock.calls[0])).toContain("Singapore");
});

describe("ItineraryService.save", () => {
  it("returns the workspace trip id after saving", async () => {
    const repository = createRepository(
      vi.fn().mockResolvedValue({ tripId: "trip-1" }),
    );
    const service = new ItineraryService(repository, createCitiesService());

    await expect(
      service.save({ itineraryId: "itinerary-1", userId: "user-1" }),
    ).resolves.toEqual({
      ok: true,
      value: { saved: true, trip_id: "trip-1" },
    });
  });

  it("does not expose another user's itinerary", async () => {
    const repository = createRepository(vi.fn().mockResolvedValue(null));
    const service = new ItineraryService(repository, createCitiesService());

    await expect(
      service.save({ itineraryId: "itinerary-1", userId: "user-2" }),
    ).resolves.toEqual({
      ok: false,
      error: {
        code: "not_found",
        statusCode: 404,
        message: "Itinerary not found",
      },
    });
  });
});

describe("ItineraryService.getForTrip", () => {
  it("returns the itinerary attached to a member trip", async () => {
    const itinerary = {
      id: "itinerary-1",
      userId: "user-1",
      title: "Tokyo Discovery",
      status: "complete",
      cities: ["tokyo"],
      numDays: 5,
      budget: 1200,
      currency: "USD",
      tripStyle: "culture",
      isPublic: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      result: {
        title: "Tokyo Discovery",
        overview: "A saved plan",
        total_cost: 1200,
        currency: "USD",
        num_days: 5,
        num_travelers: 1,
        seasonal_notes: {
          travel_month: "April",
          daylight_hours: "12h",
          sunrise_time: "06:00",
          sunset_time: "18:00",
          weather_note: "Mild",
          highlights: [],
          warnings: [],
        },
        transport_summary: [],
        days: [],
        hotels: [],
        restaurants: [],
        suggestions: [],
        budget_breakdown: {
          accommodation: 0,
          food: 0,
          activities: 0,
          transport: 0,
          contingency: 0,
          total: 1200,
          currency: "USD",
          per_person: 1200,
          per_day: 240,
        },
      },
    } as never;
    const repository = createRepository(vi.fn());
    repository.findForTrip = vi.fn().mockResolvedValue(itinerary);
    const service = new ItineraryService(repository, createCitiesService());

    await expect(
      service.getForTrip({ tripId: "trip-1", userId: "user-1" }),
    ).resolves.toEqual({ ok: true, value: itinerary });
  });

  it("does not expose a missing source itinerary", async () => {
    const repository = createRepository(vi.fn());
    repository.findForTrip = vi.fn().mockResolvedValue(null);
    const cities = createCitiesService();
    const service = new ItineraryService(repository, cities);

    await expect(
      service.getForTrip({ tripId: "trip-1", userId: "user-1" }),
    ).resolves.toEqual({
      ok: false,
      error: {
        code: "not_found",
        statusCode: 404,
        message: "Saved itinerary not found",
      },
    });
  });
});

describe("ItineraryService.generate", () => {
  it("resolves flexible dates before generation and saves dates plus the selection explanation", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const repository = createRepository(vi.fn());
    repository.createComplete = vi.fn().mockResolvedValue("flexible-1");
    const weather = {
      forPlan: vi.fn().mockImplementation(async (plan) =>
        plan.days.map((day: { date: string; city_slug: string }) => ({
          ...day,
          status: "forecast",
          precipitation_mm:
            day.date >= "2090-02-10" && day.date <= "2090-02-12" ? 0 : 20,
          temperature_min: 20,
          temperature_max: 27,
        })),
      ),
    };
    try {
      await new ItineraryService(
        repository,
        createCitiesService(),
        weather as never,
      ).generate({
        userId: "user-1",
        dto: {
          cities: ["hanoi"],
          city_names: ["Hanoi"],
          flexible_month: "2090-02",
          num_days: 3,
          currency: "USD",
          trip_style: "mixed",
          num_travelers: 2,
        },
      });
      expect(repository.createComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          request: expect.objectContaining({
            flexible_month: "2090-02",
            start_date: "2090-02-10",
            end_date: "2090-02-12",
            num_days: 3,
          }),
          result: expect.objectContaining({
            days: expect.arrayContaining([
              expect.objectContaining({ date: "2090-02-10" }),
              expect.objectContaining({ date: "2090-02-12" }),
            ]),
            seasonal_notes: expect.objectContaining({
              warnings: expect.arrayContaining([
                expect.stringContaining("Forecasts may change"),
              ]),
            }),
          }),
        }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reuses an exact saved result without constructing an AI provider", async () => {
    vi.stubEnv("AI_PROVIDER", "invalid-provider");
    const repository = createRepository(vi.fn());
    const stored = {
      title: "Saved Hanoi trip",
      days: [{ city: "Hanoi" }],
    } as never;
    repository.findReusable = vi
      .fn()
      .mockResolvedValue({ id: "saved-1", result: stored });
    try {
      const response = await new ItineraryService(
        repository,
        createCitiesService(),
      ).generate({
        userId: "user-1",
        dto: {
          cities: ["hanoi"],
          city_names: ["Hanoi"],
          num_days: 7,
          budget: 500,
          currency: "USD",
          trip_style: "budget",
          num_travelers: 3,
        },
      });
      expect(response).toMatchObject({
        status: "cached",
        cache_hit: true,
        itinerary_id: "saved-1",
        result: stored,
      });
      expect(repository.createComplete).not.toHaveBeenCalled();
      expect(repository.findReusable).toHaveBeenCalledWith({
        userId: "user-1",
        cacheKey: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("honors force_refresh and calls AI for a new version", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const repository = createRepository(vi.fn());
    repository.createComplete = vi.fn().mockResolvedValue("fresh-1");
    repository.findReusable = vi
      .fn()
      .mockResolvedValue({ id: "saved-1", result: { days: [{}] } });
    try {
      const response = await new ItineraryService(
        repository,
        createCitiesService(),
      ).generate({
        userId: "user-1",
        dto: {
          cities: ["hanoi"],
          city_names: ["Hanoi"],
          num_days: 1,
          budget: 500,
          currency: "USD",
          trip_style: "budget",
          num_travelers: 3,
          force_refresh: true,
        },
      });
      expect(response).toMatchObject({
        status: "cached",
        cache_hit: false,
        itinerary_id: "fresh-1",
      });
      expect(repository.findReusable).not.toHaveBeenCalled();
      expect(repository.createComplete).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("generates and saves an itinerary when a destination is not in the city catalog", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const repository = createRepository(vi.fn());
    repository.createComplete = vi.fn().mockResolvedValue("itinerary-1");
    const cities = createCitiesService();
    const service = new ItineraryService(repository, cities);

    try {
      const response = await service.generate({
        userId: "user-1",
        dto: {
          cities: ["unknown-place"],
          city_names: ["Unknown Place"],
          num_days: 3,
          budget: 1000,
          currency: "USD",
          trip_style: "adventure",
          num_travelers: 2,
        },
      });

      expect(response).toMatchObject({
        status: "cached",
        itinerary_id: "itinerary-1",
      });
      expect(repository.createComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user-1",
          request: expect.objectContaining({
            cities: ["unknown-place"],
            currency: "USD",
          }),
          catalogCities: [{ slug: "unknown-place", name: "Unknown Place" }],
          result: expect.objectContaining({
            days: expect.arrayContaining([
              expect.objectContaining({ city: "Unknown Place" }),
            ]),
          }),
        }),
      );
      expect(cities.remember).toHaveBeenCalledWith(
        "Unknown Place",
        "unknown-place",
      );
      expect(cities.findForPlanningEnriched).toHaveBeenCalledWith(
        "unknown-place",
        expect.objectContaining({ locale: "en" }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("AI failure persistence", () => {
  it.each([false, true])(
    "returns the original AI failure when diagnostic persistence fails=%s",
    async (databaseFails) => {
      vi.stubEnv("AI_PROVIDER", "invalid-provider");
      const repository = createRepository(vi.fn());
      if (databaseFails)
        repository.recordFailure = vi
          .fn()
          .mockRejectedValue(new Error("database down"));
      try {
        const response = await new ItineraryService(
          repository,
          createCitiesService(),
        ).generate({
          userId: "user-1",
          dto: {
            cities: ["tokyo"],
            num_days: 2,
            currency: "USD",
            trip_style: "mid_range",
            num_travelers: 1,
          },
        });
        expect(response).toMatchObject({
          status: "unsupported",
          code: "AI_UNAVAILABLE",
        });
        expect(repository.recordFailure).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: "user-1",
            provider: "invalid-provider",
            code: "AI_UNAVAILABLE",
            message: expect.any(String),
          }),
        );
        expect(repository.createComplete).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});

it.each([undefined, null])(
  "handles provider responses with absent optional cost lists (%s)",
  async (missing) => {
    const { MockAIProvider } =
      await import("../../../../../../packages/ai/src/index");
    vi.stubEnv("AI_PROVIDER", "mock");
    const overview = vi
      .spyOn(MockAIProvider.prototype, "generateOverview")
      .mockResolvedValue({
        title: "Tokyo",
        overview: "Trip",
        cities: ["tokyo"],
        total_days: 1,
        day_plan: ["Tokyo"],
      } as never);
    const detail = vi
      .spyOn(MockAIProvider.prototype, "generateDetail")
      .mockResolvedValue({
        title: "Tokyo",
        overview: "Trip",
        currency: "VND",
        num_days: 1,
        num_travelers: 1,
        days: [
          {
            day_number: 1,
            date: "2026-12-01",
            city: "Tokyo",
            title: "Tokyo",
            activities: [],
          },
        ],
        total_cost: 0,
        suggestions: [],
        seasonal_notes: {},
        budget_breakdown: {},
        hotels: missing,
        restaurants: missing,
        transport_summary: missing,
      } as never);
    const city = {
      slug: "tokyo",
      name: { en: "Tokyo" },
      country: "JP",
      currency: "JPY",
      timezone: "Asia/Tokyo",
      places: [],
      activities: [],
      lat: 35,
      lon: 139,
      popular: false,
    };
    const repository = createRepository(vi.fn());
    repository.createComplete = vi.fn().mockResolvedValue("legacy");
    try {
      await new ItineraryService(repository, {
        remember: vi.fn().mockResolvedValue(city),
        findForPlanning: vi.fn().mockResolvedValue(city),
        findForPlanningEnriched: vi.fn().mockResolvedValue(city),
      } as never).generate({
        userId: "owner",
        dto: {
          cities: ["tokyo"],
          num_days: 1,
          start_date: "2026-12-01",
          currency: "VND",
          trip_style: "mixed",
          num_travelers: 1,
          force_refresh: true,
        },
      });
      expect(repository.createComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          result: expect.objectContaining({
            hotels: expect.any(Array),
            restaurants: expect.any(Array),
            transport_summary: expect.any(Array),
          }),
        }),
      );
    } finally {
      overview.mockRestore();
      detail.mockRestore();
      vi.unstubAllEnvs();
    }
  },
);
