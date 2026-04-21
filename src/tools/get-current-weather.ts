import type { ToolDef } from "@klapom/mcp-toolkit-ts";
import { z } from "zod";
import { geocode, getCurrentWeather } from "../upstream/open-meteo-client.js";
import type { ToolsContext } from "./context.js";

const shape = {
  city: z
    .string()
    .min(1)
    .describe('City name, e.g. "München", "Berlin", "Hamburg". Uses DEFAULT_CITY if omitted.')
    .optional(),
};

export const getCurrentWeatherTool: ToolDef<typeof shape, ToolsContext> = {
  name: "get_current_weather",
  description: "Get current weather conditions and today's hourly forecast for a city.",
  shape,
  handler: async (ctx, { city }) => {
    const target = city ?? ctx.defaultCity;
    const log = ctx.logger.child({ tool: "get_current_weather", city: target });
    log.debug("invoked");

    const geo = await geocode(target);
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
          `  ${h.time}  ${h.temperature}°C  ${h.condition}${h.precipitationProbability > 20 ? `  🌧 ${h.precipitationProbability}%` : ""}`,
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
};
