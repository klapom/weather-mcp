import type { Logger } from "pino";

/**
 * Dependencies + defaults shared across weather tools.
 *
 * Built once at startup (http_server.ts / index.ts), passed into
 * registerTools + buildRestHandlers.
 */
export type ToolsContext = {
  logger: Logger;
  defaultCity: string;
  defaultTimezone: string;
};

export function loadContext(logger: Logger): ToolsContext {
  return {
    logger,
    defaultCity: process.env.DEFAULT_CITY ?? "München",
    defaultTimezone: process.env.DEFAULT_TIMEZONE ?? "Europe/Berlin",
  };
}
