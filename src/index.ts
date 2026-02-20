import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  geocode,
  getCurrentWeather,
  getDailyForecast,
} from "./open-meteo.js";

const VERSION = "0.1.0";

// Default city from env (e.g. Klaus's home city)
const DEFAULT_CITY = process.env.DEFAULT_CITY ?? "München";
const DEFAULT_TZ   = process.env.DEFAULT_TIMEZONE ?? "Europe/Berlin";

const server = new McpServer({ name: "weather-mcp", version: VERSION });

async function main() {
  server.tool(
    "get_current_weather",
    "Get current weather conditions and today's hourly forecast for a city.",
    {
      city: z
        .string()
        .default(DEFAULT_CITY)
        .describe(`City name, e.g. "München", "Berlin", "Hamburg". Default: ${DEFAULT_CITY}`),
    },
    async ({ city }) => {
      const geo = await geocode(city);
      const { current, todayHourly } = await getCurrentWeather(
        geo.latitude,
        geo.longitude,
        geo.timezone,
        `${geo.name}, ${geo.country}`,
      );

      // Compact hourly summary (every 3 hours)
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
  );

  server.tool(
    "get_forecast",
    "Get a multi-day weather forecast (up to 7 days) for a city.",
    {
      city: z
        .string()
        .default(DEFAULT_CITY)
        .describe(`City name. Default: ${DEFAULT_CITY}`),
      days: z
        .number()
        .int()
        .min(1)
        .max(7)
        .default(3)
        .describe("Number of days to forecast (1–7)"),
    },
    async ({ city, days }) => {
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
  );

  server.tool(
    "get_weather_for_date",
    "Get the weather forecast for a specific date (within the next 7 days).",
    {
      city: z.string().default(DEFAULT_CITY).describe("City name"),
      date: z
        .string()
        .describe(
          'Date in format YYYY-MM-DD, e.g. "2026-02-20". Must be within the next 7 days.',
        ),
    },
    async ({ city, date }) => {
      const geo = await geocode(city);
      const forecast = await getDailyForecast(geo.latitude, geo.longitude, geo.timezone, 7);

      // Find matching day
      const day = forecast.find((d) => {
        // d.date is "DD.MM." — compare via index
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
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `[weather-mcp] v${VERSION} started. Default city: ${DEFAULT_CITY}\n`,
  );

  const shutdown = async (signal: string) => {
    process.stderr.write(`[weather-mcp] Shutting down (${signal})...\n`);
    await server.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error) => {
  process.stderr.write(
    `[weather-mcp] Fatal: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
});
