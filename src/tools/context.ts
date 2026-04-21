import type { ToolsContext as BaseContext } from "@klapom/mcp-toolkit-ts";
import type { Logger } from "pino";

/**
 * Dependencies + defaults shared across weather tools.
 *
 * Extends toolkit's ToolsContext with weather-specific defaults.
 */
export type ToolsContext = BaseContext & {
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
