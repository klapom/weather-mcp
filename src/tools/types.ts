import type { z } from "zod";
import type { ToolResult } from "../lib/dual-server.js";
import type { ToolsContext } from "./context.js";

/**
 * One tool definition = one source of truth (ADR-006).
 */
export type ToolDef<S extends z.ZodRawShape> = {
  name: string;
  description: string;
  shape: S;
  handler: (ctx: ToolsContext, args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>;
};
