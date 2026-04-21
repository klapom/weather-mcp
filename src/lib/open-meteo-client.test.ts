import { afterEach, describe, expect, it, vi } from "vitest";
import { errorResponse, jsonResponse, mockFetchSequence } from "../test-utils.js";
import {
  describeWeatherCode,
  geocode,
  getCurrentWeather,
  getDailyForecast,
} from "./open-meteo-client.js";

describe("describeWeatherCode", () => {
  it.each([
    [0, "☀️ Klarer Himmel"],
    [1, "🌤️ Überwiegend klar"],
    [2, "⛅ Teilweise bewölkt"],
    [3, "☁️ Bedeckt"],
    [45, "🌫️ Nebel"],
    [61, "🌧️ Leichter Regen"],
    [63, "🌧️ Regen"],
    [65, "🌧️ Starker Regen"],
    [71, "🌨️ Leichter Schneefall"],
    [73, "❄️ Schneefall"],
    [75, "❄️ Starker Schneefall"],
    [80, "🌦️ Leichte Regenschauer"],
    [95, "⛈️ Gewitter"],
  ])("code %i → %s", (code, expected) => {
    expect(describeWeatherCode(code)).toBe(expected);
  });

  it("returns fallback for unknown code", () => {
    expect(describeWeatherCode(999)).toBe("Unbekannt (Code 999)");
  });
});

describe("geocode", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns GeoResult on success", async () => {
    globalThis.fetch = mockFetchSequence([
      jsonResponse({
        results: [
          {
            name: "München",
            country: "Deutschland",
            latitude: 48.1374,
            longitude: 11.5755,
            timezone: "Europe/Berlin",
          },
        ],
      }),
    ]);
    const result = await geocode("München");
    expect(result).toEqual({
      name: "München",
      country: "Deutschland",
      latitude: 48.1374,
      longitude: 11.5755,
      timezone: "Europe/Berlin",
    });
  });

  it("defaults timezone to Europe/Berlin when missing", async () => {
    globalThis.fetch = mockFetchSequence([
      jsonResponse({
        results: [{ name: "X", country: "Y", latitude: 0, longitude: 0 }],
      }),
    ]);
    const result = await geocode("X");
    expect(result.timezone).toBe("Europe/Berlin");
  });

  it("throws when city not found", async () => {
    globalThis.fetch = mockFetchSequence([jsonResponse({ results: [] })]);
    await expect(geocode("Xyzzy")).rejects.toThrow(/Ort nicht gefunden: "Xyzzy"/);
  });

  it("throws descriptive error when API fails", async () => {
    globalThis.fetch = mockFetchSequence([errorResponse(503, "Service Unavailable")]);
    await expect(geocode("München")).rejects.toThrow(/Geocoding failed: 503/);
  });

  it("throws timeout error on abort", async () => {
    globalThis.fetch = vi.fn().mockImplementation(() => {
      const err = new Error("aborted");
      err.name = "AbortError";
      return Promise.reject(err);
    });
    await expect(geocode("München")).rejects.toThrow(/timed out/);
  });

  it("wraps unexpected fetch errors with cause", async () => {
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.reject(new TypeError("network down")));
    await expect(geocode("München")).rejects.toThrow(/Geocoding error: network down/);
  });
});

describe("getCurrentWeather", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns current + hourly entries", async () => {
    globalThis.fetch = mockFetchSequence([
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
          time: ["2026-04-21T10:00", "2026-04-21T11:00"],
          temperature_2m: [12, 13],
          weather_code: [2, 3],
          precipitation_probability: [15, 30],
          wind_speed_10m: [12, 14],
        },
      }),
    ]);
    const { current, todayHourly } = await getCurrentWeather(
      48.14,
      11.58,
      "Europe/Berlin",
      "München, DE",
    );
    expect(current.location).toBe("München, DE");
    expect(current.temperature).toBe(12);
    expect(current.feelsLike).toBe(11);
    expect(current.humidity).toBe(72);
    expect(current.windSpeed).toBe(14);
    expect(current.windDirection).toBe("S");
    expect(current.isDay).toBe(true);
    expect(todayHourly).toHaveLength(2);
    expect(todayHourly[0]?.time).toBe("10:00");
  });

  it("throws on non-OK response", async () => {
    globalThis.fetch = mockFetchSequence([errorResponse(502, "Bad Gateway")]);
    await expect(getCurrentWeather(0, 0, "UTC", "test")).rejects.toThrow(
      /Weather fetch failed: 502/,
    );
  });

  it("falls back to 0 for null entries in arrays", async () => {
    globalThis.fetch = mockFetchSequence([
      jsonResponse({
        current: {
          temperature_2m: 0,
          apparent_temperature: 0,
          relative_humidity_2m: 0,
          wind_speed_10m: 0,
          wind_direction_10m: 0,
          weather_code: 0,
          is_day: 0,
        },
        hourly: {
          time: ["2026-04-21T10:00"],
          temperature_2m: [],
          weather_code: [],
          precipitation_probability: [null],
          wind_speed_10m: [],
        },
      }),
    ]);
    const { todayHourly } = await getCurrentWeather(0, 0, "UTC", "test");
    expect(todayHourly[0]?.temperature).toBe(0);
    expect(todayHourly[0]?.precipitationProbability).toBe(0);
    expect(todayHourly[0]?.windSpeed).toBe(0);
  });
});

describe("getDailyForecast", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("maps daily entries including weekdays", async () => {
    globalThis.fetch = mockFetchSequence([
      jsonResponse({
        daily: {
          time: ["2026-04-21"],
          weather_code: [61],
          temperature_2m_max: [18],
          temperature_2m_min: [9],
          precipitation_sum: [2.3],
          precipitation_probability_max: [45],
          wind_speed_10m_max: [22],
          sunrise: ["2026-04-21T06:20"],
          sunset: ["2026-04-21T20:10"],
        },
      }),
    ]);
    const forecast = await getDailyForecast(48.14, 11.58, "Europe/Berlin", 1);
    expect(forecast).toHaveLength(1);
    const [day] = forecast;
    expect(day?.condition).toContain("Regen");
    expect(day?.tempMax).toBe(18);
    expect(day?.tempMin).toBe(9);
    expect(day?.precipitationProbability).toBe(45);
    expect(day?.sunrise).toBe("06:20");
  });

  it("throws on forecast failure", async () => {
    globalThis.fetch = mockFetchSequence([errorResponse(500, "ISE")]);
    await expect(getDailyForecast(0, 0, "UTC", 3)).rejects.toThrow(/Forecast fetch failed: 500/);
  });

  it("falls back to defaults for null/missing array entries", async () => {
    globalThis.fetch = mockFetchSequence([
      jsonResponse({
        daily: {
          time: ["2026-04-21"],
          weather_code: [],
          temperature_2m_max: [],
          temperature_2m_min: [],
          precipitation_sum: [null],
          precipitation_probability_max: [null],
          wind_speed_10m_max: [],
          sunrise: [],
          sunset: [],
        },
      }),
    ]);
    const forecast = await getDailyForecast(0, 0, "UTC", 1);
    const [day] = forecast;
    expect(day?.tempMax).toBe(0);
    expect(day?.tempMin).toBe(0);
    expect(day?.precipitationSum).toBe(0);
    expect(day?.precipitationProbability).toBe(0);
    expect(day?.windSpeedMax).toBe(0);
    expect(day?.sunrise).toBe("");
    expect(day?.sunset).toBe("");
  });
});
