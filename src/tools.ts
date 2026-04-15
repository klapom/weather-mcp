/**
 * Shared tool definitions for weather-mcp.
 *
 * One source of truth for the REST wrapper and the MCP (Streamable-HTTP + stdio)
 * server. Each tool is described once here (name, description, zod schema, handler)
 * and consumed by both surfaces.
 */
import { z } from "zod";
import {
  geocode,
  getCurrentWeather,
  getDailyForecast,
} from "./open-meteo.js";

export const DEFAULT_CITY = process.env.DEFAULT_CITY ?? "München";
export const DEFAULT_TZ = process.env.DEFAULT_TIMEZONE ?? "Europe/Berlin";

export type ToolResult = { content: Array<{ type: "text"; text: string }> };

type ToolDef<S extends z.ZodRawShape> = {
  name: string;
  description: string;
  shape: S;
  example: Record<string, unknown>;
  handler: (args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>;
};

const getCurrentWeatherTool = {
  name: "get_current_weather",
  description:
    "Get current weather conditions and today's hourly forecast for a city.",
  shape: {
    city: z
      .string()
      .default(DEFAULT_CITY)
      .describe(
        `City name, e.g. "München", "Berlin", "Hamburg". Default: ${DEFAULT_CITY}`,
      ),
  },
  example: { city: DEFAULT_CITY },
  handler: async ({ city }: { city: string }): Promise<ToolResult> => {
    const geo = await geocode(city);
    const { current, todayHourly } = await getCurrentWeather(
      geo.latitude,
      geo.longitude,
      geo.timezone,
      `${geo.name}, ${geo.country}`,
    );
    const hourlyLines = todayHourly
      .filter((_, i) => i % 3 === 0)
      .map(
        (h) =>
          `  ${h.time}  ${h.temperature}°C  ${h.condition}` +
          (h.precipitationProbability > 20
            ? `  🌧 ${h.precipitationProbability}%`
            : ""),
      )
      .join("\n");
    const text =
      `Wetter in ${current.location}\n` +
      `${current.condition}\n` +
      `Temperatur: ${current.temperature}°C (gefühlt ${current.feelsLike}°C)\n` +
      `Luftfeuchtigkeit: ${current.humidity}%\n` +
      `Wind: ${current.windSpeed} km/h ${current.windDirection}\n` +
      `\nHeute stündlich:\n${hourlyLines}`;
    return { content: [{ type: "text", text }] };
  },
} satisfies ToolDef<{ city: z.ZodDefault<z.ZodString> }>;

const getForecastTool = {
  name: "get_forecast",
  description: "Get a multi-day weather forecast (up to 7 days) for a city.",
  shape: {
    city: z.string().default(DEFAULT_CITY).describe(`City name. Default: ${DEFAULT_CITY}`),
    days: z
      .number()
      .int()
      .min(1)
      .max(7)
      .default(3)
      .describe("Number of days to forecast (1–7)"),
  },
  example: { city: DEFAULT_CITY, days: 3 },
  handler: async ({ city, days }: { city: string; days: number }): Promise<ToolResult> => {
    const geo = await geocode(city);
    const forecast = await getDailyForecast(
      geo.latitude,
      geo.longitude,
      geo.timezone,
      days,
    );
    const lines = forecast.map(
      (d) =>
        `${d.weekday} ${d.date}  ${d.condition}\n` +
        `  🌡 ${d.tempMin}–${d.tempMax}°C` +
        (d.precipitationProbability > 20
          ? `  🌧 ${d.precipitationProbability}% (${d.precipitationSum} mm)`
          : "") +
        `  💨 max. ${d.windSpeedMax} km/h` +
        `  🌅 ${d.sunrise}  🌇 ${d.sunset}`,
    );
    const text =
      `${days}-Tage-Vorhersage für ${geo.name}:\n\n` + lines.join("\n\n");
    return { content: [{ type: "text", text }] };
  },
} satisfies ToolDef<{
  city: z.ZodDefault<z.ZodString>;
  days: z.ZodDefault<z.ZodNumber>;
}>;

const getWeatherForDateTool = {
  name: "get_weather_for_date",
  description:
    "Get the weather forecast for a specific date (within the next 7 days).",
  shape: {
    city: z.string().default(DEFAULT_CITY).describe("City name"),
    date: z
      .string()
      .describe(
        'Date in format YYYY-MM-DD, e.g. "2026-02-20". Must be within the next 7 days.',
      ),
  },
  example: { city: DEFAULT_CITY, date: "2026-04-20" },
  handler: async ({ city, date }: { city: string; date: string }): Promise<ToolResult> => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error(
        `Invalid 'date' (expected YYYY-MM-DD), got: ${JSON.stringify(date)}`,
      );
    }
    const geo = await geocode(city);
    const forecast = await getDailyForecast(geo.latitude, geo.longitude, geo.timezone, 7);
    const day = forecast.find((d) => {
      const target = new Date(date);
      const dayStr =
        `${String(target.getDate()).padStart(2, "0")}.` +
        `${String(target.getMonth() + 1).padStart(2, "0")}.`;
      return d.date === dayStr;
    });
    if (!day) {
      return {
        content: [
          {
            type: "text",
            text: `Kein Forecast für ${date} verfügbar (nur bis zu 7 Tage im Voraus).`,
          },
        ],
      };
    }
    const text =
      `Wetter für ${day.weekday}, ${day.date} in ${geo.name}:\n` +
      `${day.condition}\n` +
      `Temperatur: ${day.tempMin}–${day.tempMax}°C\n` +
      (day.precipitationProbability > 0
        ? `Regenwahrscheinlichkeit: ${day.precipitationProbability}% (${day.precipitationSum} mm)\n`
        : "") +
      `Wind: max. ${day.windSpeedMax} km/h\n` +
      `Sonnenaufgang: ${day.sunrise}  Sonnenuntergang: ${day.sunset}`;
    return { content: [{ type: "text", text }] };
  },
} satisfies ToolDef<{
  city: z.ZodDefault<z.ZodString>;
  date: z.ZodString;
}>;

export const TOOL_DEFS = [
  getCurrentWeatherTool,
  getForecastTool,
  getWeatherForDateTool,
] as const;

export const TOOLS_BY_NAME: Record<
  string,
  {
    description: string;
    example: Record<string, unknown>;
    call: (args: Record<string, unknown>) => Promise<ToolResult>;
    shape: z.ZodRawShape;
  }
> = Object.fromEntries(
  TOOL_DEFS.map((t) => [
    t.name,
    {
      description: t.description,
      example: t.example,
      shape: t.shape,
      call: (args: Record<string, unknown>) => {
        const parsed = z.object(t.shape).parse(args);
        return (t.handler as (a: unknown) => Promise<ToolResult>)(parsed);
      },
    },
  ]),
);
