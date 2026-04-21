import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetchSequence, testContext } from "../test-utils.js";
import { getWeatherForDateTool } from "./get-weather-for-date.js";

const ctx = testContext({ defaultCity: "München", defaultTimezone: "Europe/Berlin" });

const geoMuenchen = () =>
  jsonResponse({
    results: [
      {
        name: "München",
        country: "Deutschland",
        latitude: 48.14,
        longitude: 11.58,
        timezone: "Europe/Berlin",
      },
    ],
  });

function daily7(startIso: string) {
  const dates: string[] = [];
  const d0 = new Date(startIso);
  for (let i = 0; i < 7; i++) {
    const d = new Date(d0.getTime() + i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return jsonResponse({
    daily: {
      time: dates,
      weather_code: [2, 61, 0, 3, 45, 95, 1],
      temperature_2m_max: [18, 15, 20, 17, 12, 9, 22],
      temperature_2m_min: [9, 8, 10, 7, 4, 2, 14],
      precipitation_sum: [0, 4.1, 0, 0.2, 0, 12, 0],
      precipitation_probability_max: [10, 70, 5, 15, 0, 90, 5],
      wind_speed_10m_max: [18, 22, 15, 20, 25, 30, 12],
      sunrise: dates.map((d) => `${d}T06:20`),
      sunset: dates.map((d) => `${d}T20:10`),
    },
  });
}

describe("get_weather_for_date", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns forecast for a matching date within range", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), daily7("2026-04-21")]);
    const result = await getWeatherForDateTool.handler(ctx, {
      city: "München",
      date: "2026-04-22",
    });
    const text = result.content[0]?.text ?? "";
    expect(text).toContain("Wetter für");
    expect(text).toContain("in München");
    expect(text).toContain("Temperatur: 8–15°C");
    expect(text).toContain("Regenwahrscheinlichkeit: 70%");
  });

  it("returns friendly message when date is out of range", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), daily7("2026-04-21")]);
    const result = await getWeatherForDateTool.handler(ctx, {
      city: "München",
      date: "2099-01-01",
    });
    expect(result.content[0]?.text).toContain("Kein Forecast für 2099-01-01 verfügbar");
  });

  it("uses defaultCity when omitted", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), daily7("2026-04-21")]);
    const result = await getWeatherForDateTool.handler(ctx, { date: "2026-04-21" });
    expect(result.content[0]?.text).toContain("München");
  });

  it("rejects invalid date format via Zod", () => {
    const parseResult = getWeatherForDateTool.shape.date.safeParse("21.04.2026");
    expect(parseResult.success).toBe(false);
  });

  it("omits Niederschlagswahrscheinlichkeit when probability is 0", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), daily7("2026-04-21")]);
    const result = await getWeatherForDateTool.handler(ctx, {
      city: "München",
      date: "2026-04-25", // index 4: probability_max = 0
    });
    const text = result.content[0]?.text ?? "";
    expect(text).not.toContain("Regenwahrscheinlichkeit");
  });
});
