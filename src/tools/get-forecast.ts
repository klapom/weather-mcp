import type { ToolDef } from "@klapom/mcp-toolkit-ts";
import { z } from "zod";
import { geocode, getDailyForecast } from "../upstream/open-meteo-client.js";
import type { ToolsContext } from "./context.js";

const shape = {
  city: z.string().min(1).describe("City name. Uses DEFAULT_CITY if omitted.").optional(),
  days: z
    .number()
    .int()
    .min(1)
    .max(7)
    .default(3)
    .describe("Number of days to forecast (1–7). Default: 3."),
};

export const getForecastTool: ToolDef<typeof shape, ToolsContext> = {
  name: "get_forecast",
  description: "Get a multi-day weather forecast (up to 7 days) for a city.",
  shape,
  handler: async (ctx, { city, days }) => {
    const target = city ?? ctx.defaultCity;
    const log = ctx.logger.child({ tool: "get_forecast", city: target, days });
    log.debug("invoked");

    const geo = await geocode(target);
    const forecast = await getDailyForecast(geo.latitude, geo.longitude, geo.timezone, days);

    const lines = forecast.map(
      (d) =>
        `${d.weekday} ${d.date}  ${d.condition}\n  🌡 ${d.tempMin}–${d.tempMax}°C${
          d.precipitationProbability > 20
            ? `  🌧 ${d.precipitationProbability}% (${d.precipitationSum} mm)`
            : ""
        }  💨 max. ${d.windSpeedMax} km/h  🌅 ${d.sunrise}  🌇 ${d.sunset}`,
    );

    const text = `${days}-Tage-Vorhersage für ${geo.name}:\n\n${lines.join("\n\n")}`;

    return { content: [{ type: "text", text }] };
  },
};
