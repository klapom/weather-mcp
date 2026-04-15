/**
 * HTTP wrapper for weather-mcp (stdio-only MCP server).
 *
 * Exposes each MCP tool as a simple POST /tools/<name> endpoint.
 * Re-uses the same open-meteo helpers as src/index.ts (no subprocess,
 * no MCP SDK re-use) so we avoid the stdio transport entirely.
 *
 * Body = tool args (JSON).
 * Response = { ok: true, content: [...] }  (mirrors MCP tool output shape).
 *
 * Env:
 *   HTTP_PORT           default 8204
 *   HTTP_HOST           default 0.0.0.0
 *   DEFAULT_CITY        default "München"
 *   DEFAULT_TIMEZONE    default "Europe/Berlin"
 */
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import {
  geocode,
  getCurrentWeather,
  getDailyForecast,
} from "./open-meteo.js";

const VERSION = "0.1.0";
const PORT = Number(process.env.HTTP_PORT ?? 8204);
const HOST = process.env.HTTP_HOST ?? "0.0.0.0";
const DEFAULT_CITY = process.env.DEFAULT_CITY ?? "München";
const DEFAULT_TZ = process.env.DEFAULT_TIMEZONE ?? "Europe/Berlin";

type ToolResult = { content: Array<{ type: "text"; text: string }> };
type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult>;

// ---------------------- tool implementations ----------------------

const getCurrentWeatherTool: ToolHandler = async (args) => {
  const city = typeof args.city === "string" && args.city.length > 0 ? args.city : DEFAULT_CITY;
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
};

const getForecastTool: ToolHandler = async (args) => {
  const city = typeof args.city === "string" && args.city.length > 0 ? args.city : DEFAULT_CITY;
  let days = typeof args.days === "number" ? Math.trunc(args.days) : 3;
  if (days < 1) days = 1;
  if (days > 7) days = 7;
  const geo = await geocode(city);
  const forecast = await getDailyForecast(geo.latitude, geo.longitude, geo.timezone, days);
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
  const text = `${days}-Tage-Vorhersage für ${geo.name}:\n\n` + lines.join("\n\n");
  return { content: [{ type: "text", text }] };
};

const getWeatherForDateTool: ToolHandler = async (args) => {
  const city = typeof args.city === "string" && args.city.length > 0 ? args.city : DEFAULT_CITY;
  const date = typeof args.date === "string" ? args.date : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid 'date' (expected YYYY-MM-DD), got: ${JSON.stringify(args.date)}`);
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
};

const TOOLS: Record<string, { description: string; handler: ToolHandler; example: Record<string, unknown> }> = {
  get_current_weather: {
    description: "Get current weather conditions and today's hourly forecast for a city.",
    handler: getCurrentWeatherTool,
    example: { city: DEFAULT_CITY },
  },
  get_forecast: {
    description: "Get a multi-day weather forecast (up to 7 days) for a city.",
    handler: getForecastTool,
    example: { city: DEFAULT_CITY, days: 3 },
  },
  get_weather_for_date: {
    description: "Get the weather forecast for a specific date (within the next 7 days).",
    handler: getWeatherForDateTool,
    example: { city: DEFAULT_CITY, date: "2026-04-20" },
  },
};

// ---------------------- HTTP glue ----------------------

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const method = req.method ?? "GET";
  const url = req.url ?? "/";

  try {
    if (method === "GET" && (url === "/" || url === "/health")) {
      sendJson(res, 200, {
        service: "weather-mcp-http",
        version: VERSION,
        defaultCity: DEFAULT_CITY,
        defaultTimezone: DEFAULT_TZ,
        tools: Object.keys(TOOLS),
      });
      return;
    }

    if (method === "GET" && url === "/tools") {
      sendJson(res, 200, {
        tools: Object.entries(TOOLS).map(([name, t]) => ({
          name,
          description: t.description,
          example: t.example,
        })),
      });
      return;
    }

    if (method === "POST" && url.startsWith("/tools/")) {
      const name = url.slice("/tools/".length).split("?")[0];
      const tool = TOOLS[name];
      if (!tool) {
        sendJson(res, 404, { ok: false, error: `Unknown tool: ${name}` });
        return;
      }
      const raw = await readBody(req);
      let args: Record<string, unknown> = {};
      if (raw.trim().length > 0) {
        try {
          args = JSON.parse(raw);
          if (typeof args !== "object" || args === null || Array.isArray(args)) {
            throw new Error("Body must be a JSON object");
          }
        } catch (e) {
          sendJson(res, 400, {
            ok: false,
            error: `Invalid JSON body: ${e instanceof Error ? e.message : String(e)}`,
          });
          return;
        }
      }
      const result = await tool.handler(args);
      sendJson(res, 200, { ok: true, ...result });
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found", method, url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[weather-mcp-http] Error handling ${method} ${url}: ${msg}\n`);
    sendJson(res, 500, { ok: false, error: msg });
  }
});

server.listen(PORT, HOST, () => {
  process.stderr.write(
    `[weather-mcp-http] v${VERSION} listening on ${HOST}:${PORT}  (default city: ${DEFAULT_CITY}, tz: ${DEFAULT_TZ})\n`,
  );
});

const shutdown = (signal: string) => {
  process.stderr.write(`[weather-mcp-http] Shutting down (${signal})...\n`);
  server.close(() => process.exit(0));
  // Hard exit if close hangs
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
