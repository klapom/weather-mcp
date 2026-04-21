import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetchSequence, testContext } from "../test-utils.js";
import { getForecastTool } from "./get-forecast.js";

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

const forecast3Days = () =>
  jsonResponse({
    daily: {
      time: ["2026-04-21", "2026-04-22", "2026-04-23"],
      weather_code: [2, 61, 0],
      temperature_2m_max: [18, 15, 20],
      temperature_2m_min: [9, 8, 10],
      precipitation_sum: [0, 4.1, 0],
      precipitation_probability_max: [10, 70, 5],
      wind_speed_10m_max: [18, 22, 15],
      sunrise: ["2026-04-21T06:20", "2026-04-22T06:18", "2026-04-23T06:16"],
      sunset: ["2026-04-21T20:10", "2026-04-22T20:12", "2026-04-23T20:14"],
    },
  });

describe("get_forecast", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns multi-day forecast text", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), forecast3Days()]);
    const result = await getForecastTool.handler(ctx, { city: "München", days: 3 });
    const text = result.content[0]?.text ?? "";
    expect(text).toContain("3-Tage-Vorhersage für München:");
    expect(text).toMatch(/🌡 9–18°C/);
    expect(text).toMatch(/🌧 70%/);
    expect(text).toContain("💨 max. 22 km/h");
    expect(text).toContain("🌅 06:20");
  });

  it("uses default days (3) when omitted", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), forecast3Days()]);
    const result = await getForecastTool.handler(ctx, { city: "München", days: 3 });
    expect(result.content[0]?.text).toContain("3-Tage-Vorhersage");
  });

  it("uses defaultCity when omitted", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), forecast3Days()]);
    const result = await getForecastTool.handler(ctx, { days: 3 });
    expect(result.content[0]?.text).toContain("München");
  });
});
