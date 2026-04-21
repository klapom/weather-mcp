import type { ToolDef } from "@klapom/mcp-toolkit-ts";
import { z } from "zod";
import { geocode, getDailyForecast } from "../upstream/open-meteo-client.js";
import type { ToolsContext } from "./context.js";

const shape = {
  city: z.string().min(1).describe("City name. Uses DEFAULT_CITY if omitted.").optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected date in format YYYY-MM-DD")
    .describe('Date in format YYYY-MM-DD (e.g. "2026-04-25"). Must be within the next 7 days.'),
};

export const getWeatherForDateTool: ToolDef<typeof shape, ToolsContext> = {
  name: "get_weather_for_date",
  description: "Get the weather forecast for a specific date (within the next 7 days).",
  shape,
  handler: async (ctx, { city, date }) => {
    const target = city ?? ctx.defaultCity;
    const log = ctx.logger.child({ tool: "get_weather_for_date", city: target, date });
    log.debug("invoked");

    const geo = await geocode(target);
    const forecast = await getDailyForecast(geo.latitude, geo.longitude, geo.timezone, 7);

    const day = forecast.find((d) => {
      const t = new Date(date);
      const dayStr = `${String(t.getDate()).padStart(2, "0")}.${String(t.getMonth() + 1).padStart(2, "0")}.`;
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

    const text = `Wetter für ${day.weekday}, ${day.date} in ${geo.name}:\n${day.condition}\nTemperatur: ${day.tempMin}–${day.tempMax}°C\n${
      day.precipitationProbability > 0
        ? `Regenwahrscheinlichkeit: ${day.precipitationProbability}% (${day.precipitationSum} mm)\n`
        : ""
    }Wind: max. ${day.windSpeedMax} km/h\nSonnenaufgang: ${day.sunrise}  Sonnenuntergang: ${day.sunset}`;

    return { content: [{ type: "text", text }] };
  },
};
