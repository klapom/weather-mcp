import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  describeWeatherCode,
  geocode,
  getCurrentWeather,
  getDailyForecast,
} from "./open-meteo.js";

// ── describeWeatherCode ──────────────────────────────────────────────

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

// ── geocode ──────────────────────────────────────────────────────────

describe("geocode", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns GeoResult on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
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
      }),
    );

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
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [
            {
              name: "X",
              country: "Y",
              latitude: 0,
              longitude: 0,
              timezone: undefined,
            },
          ],
        }),
      }),
    );

    const result = await geocode("X");
    expect(result.timezone).toBe("Europe/Berlin");
  });

  it("throws when results array is empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ results: [] }),
      }),
    );

    await expect(geocode("Nirgendwo")).rejects.toThrow("Ort nicht gefunden");
  });

  it("throws when results is undefined", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }),
    );

    await expect(geocode("Nirgendwo")).rejects.toThrow("Ort nicht gefunden");
  });

  it("throws on non-ok HTTP response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500 }),
    );

    await expect(geocode("München")).rejects.toThrow("Geocoding error: 500");
  });
});

// ── getCurrentWeather ────────────────────────────────────────────────

describe("getCurrentWeather", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function mockCurrentResponse() {
    return {
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 5.7,
          apparent_temperature: 2.3,
          relative_humidity_2m: 65,
          wind_speed_10m: 12.4,
          wind_direction_10m: 180, // S
          weather_code: 3,
          is_day: 1,
        },
        hourly: {
          time: ["2026-02-19T00:00", "2026-02-19T01:00"],
          temperature_2m: [3.2, 2.8],
          weather_code: [0, 45],
          precipitation_probability: [10, 50],
          wind_speed_10m: [8.1, 7.6],
        },
      }),
    };
  }

  it("maps current weather fields correctly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockCurrentResponse()));

    const { current } = await getCurrentWeather(48.1, 11.5, "Europe/Berlin", "München");

    expect(current.location).toBe("München");
    expect(current.temperature).toBe(6); // Math.round(5.7)
    expect(current.feelsLike).toBe(2); // Math.round(2.3)
    expect(current.humidity).toBe(65);
    expect(current.windSpeed).toBe(12); // Math.round(12.4)
    expect(current.windDirection).toBe("S"); // 180°
    expect(current.condition).toBe("☁️ Bedeckt"); // code 3
    expect(current.isDay).toBe(true);
  });

  it("isDay is false when is_day=0", async () => {
    const resp = mockCurrentResponse();
    const origJson = resp.json;
    resp.json = async () => {
      const d = await origJson();
      d.current.is_day = 0;
      return d;
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(resp));

    const { current } = await getCurrentWeather(48.1, 11.5, "Europe/Berlin", "X");
    expect(current.isDay).toBe(false);
  });

  it("maps todayHourly entries correctly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockCurrentResponse()));

    const { todayHourly } = await getCurrentWeather(48.1, 11.5, "Europe/Berlin", "X");

    expect(todayHourly).toHaveLength(2);
    expect(todayHourly[0]).toEqual({
      time: "00:00",
      temperature: 3,
      condition: "☀️ Klarer Himmel",
      precipitationProbability: 10,
      windSpeed: 8,
    });
    expect(todayHourly[1]).toEqual({
      time: "01:00",
      temperature: 3, // Math.round(2.8)
      condition: "🌫️ Nebel",
      precipitationProbability: 50,
      windSpeed: 8,
    });
  });

  it("throws on non-ok response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    );

    await expect(
      getCurrentWeather(48.1, 11.5, "Europe/Berlin", "X"),
    ).rejects.toThrow("Weather API error: 503");
  });

  // Test windDegToDir indirectly through various wind directions
  it.each([
    [0, "N"],
    [45, "NO"],
    [90, "O"],
    [135, "SO"],
    [180, "S"],
    [225, "SW"],
    [270, "W"],
    [315, "NW"],
    [360, "N"], // wraps around
  ])("wind direction %i° → %s", async (deg, expected) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          current: {
            temperature_2m: 0,
            apparent_temperature: 0,
            relative_humidity_2m: 0,
            wind_speed_10m: 0,
            wind_direction_10m: deg,
            weather_code: 0,
            is_day: 1,
          },
          hourly: {
            time: [],
            temperature_2m: [],
            weather_code: [],
            precipitation_probability: [],
            wind_speed_10m: [],
          },
        }),
      }),
    );

    const { current } = await getCurrentWeather(0, 0, "UTC", "X");
    expect(current.windDirection).toBe(expected);
  });
});

// ── getDailyForecast ─────────────────────────────────────────────────

describe("getDailyForecast", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function mockDailyResponse() {
    return {
      ok: true,
      json: async () => ({
        daily: {
          // 2026-02-19 is a Thursday, 2026-02-20 is a Friday
          time: ["2026-02-19", "2026-02-20"],
          weather_code: [3, 61],
          temperature_2m_max: [8.7, 6.2],
          temperature_2m_min: [1.3, -0.8],
          precipitation_sum: [0, 5.2],
          precipitation_probability_max: [10, 80],
          wind_speed_10m_max: [22.4, 35.1],
          sunrise: ["2026-02-19T07:15", "2026-02-20T07:13"],
          sunset: ["2026-02-19T17:45", "2026-02-20T17:47"],
        },
      }),
    };
  }

  it("maps daily forecast correctly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockDailyResponse()));

    const forecast = await getDailyForecast(48.1, 11.5, "Europe/Berlin", 2);

    expect(forecast).toHaveLength(2);
    expect(forecast[0]).toEqual({
      date: "19.02.",
      weekday: "Donnerstag",
      tempMin: 1,
      tempMax: 9,
      condition: "☁️ Bedeckt",
      precipitationSum: 0,
      precipitationProbability: 10,
      windSpeedMax: 22,
      sunrise: "07:15",
      sunset: "17:45",
    });
    expect(forecast[1]).toEqual({
      date: "20.02.",
      weekday: "Freitag",
      tempMin: -1,
      tempMax: 6,
      condition: "🌧️ Leichter Regen",
      precipitationSum: 5.2,
      precipitationProbability: 80,
      windSpeedMax: 35,
      sunrise: "07:13",
      sunset: "17:47",
    });
  });

  it("throws on non-ok response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 429 }),
    );

    await expect(
      getDailyForecast(48.1, 11.5, "Europe/Berlin", 3),
    ).rejects.toThrow("Weather API error: 429");
  });

  it("handles null precipitation values with fallback to 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          daily: {
            time: ["2026-02-19"],
            weather_code: [0],
            temperature_2m_max: [10],
            temperature_2m_min: [0],
            precipitation_sum: [null],
            precipitation_probability_max: [null],
            wind_speed_10m_max: [5],
            sunrise: ["2026-02-19T07:00"],
            sunset: ["2026-02-19T17:00"],
          },
        }),
      }),
    );

    const forecast = await getDailyForecast(0, 0, "UTC", 1);
    expect(forecast[0].precipitationSum).toBe(0);
    expect(forecast[0].precipitationProbability).toBe(0);
  });
});
