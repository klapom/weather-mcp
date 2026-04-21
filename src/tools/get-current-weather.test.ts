import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, mockFetchSequence, testContext } from "../test-utils.js";
import { getCurrentWeatherTool } from "./get-current-weather.js";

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

const currentMuenchen = () =>
  jsonResponse({
    current: {
      temperature_2m: 12.4,
      apparent_temperature: 10.8,
      relative_humidity_2m: 72,
      wind_speed_10m: 14.2,
      wind_direction_10m: 180,
      weather_code: 2,
      is_day: 1,
    },
    hourly: {
      time: ["2026-04-21T10:00", "2026-04-21T13:00", "2026-04-21T16:00"],
      temperature_2m: [12, 14, 13],
      weather_code: [2, 61, 3],
      precipitation_probability: [45, 10, 20],
      wind_speed_10m: [12, 14, 11],
    },
  });

describe("get_current_weather", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns German summary for a city", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), currentMuenchen()]);
    const result = await getCurrentWeatherTool.handler(ctx, { city: "München" });
    const text = result.content[0]?.text ?? "";
    expect(text).toContain("Wetter in München, Deutschland");
    expect(text).toContain("Temperatur: 12°C (gefühlt 11°C)");
    expect(text).toContain("Luftfeuchtigkeit: 72%");
    expect(text).toContain("Wind: 14 km/h S");
    expect(text).toContain("Heute stündlich:");
    // precipitation ≥20% is tagged with 🌧
    expect(text).toContain("🌧 45%");
  });

  it("falls back to defaultCity when input omits city", async () => {
    globalThis.fetch = mockFetchSequence([geoMuenchen(), currentMuenchen()]);
    const result = await getCurrentWeatherTool.handler(ctx, {});
    expect(result.content[0]?.text).toContain("Wetter in München");
  });

  it("propagates geocode error when city unknown", async () => {
    globalThis.fetch = mockFetchSequence([jsonResponse({ results: [] })]);
    await expect(getCurrentWeatherTool.handler(ctx, { city: "Xyzzy" })).rejects.toThrow(
      /Ort nicht gefunden/,
    );
  });
});
