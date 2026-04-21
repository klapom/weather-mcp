/**
 * Test utilities for tool-handler tests.
 *
 * Unit tests mock `globalThis.fetch` directly with `vi.fn()` (see
 * src/tools/*.test.ts). This file collects the 2–3 helpers that make
 * that less verbose. Not an MSW replacement — for integration tests that need
 * to exercise real fetch paths through the full server, consider adding MSW
 * in your service repo.
 *
 * Note: ToolsContext is service-specific, so there's no generic `testContext`
 * helper. Build it inline in test files (trivial — logger + service-specific
 * fields).
 */
import pino, { type Logger } from "pino";
import type { ToolsContext } from "./tools/context.js";

/**
 * Build a `Response` with JSON body. Default status 200.
 */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Build a `Response` that represents a failure. Default 500.
 */
export function errorResponse(
  status = 500,
  statusText = "Internal Server Error",
  body = "",
): Response {
  return new Response(body, { status, statusText });
}

/**
 * Build a ToolsContext with a silent logger + default weather fields.
 * Override any field via the param.
 */
export function testContext(overrides: Partial<ToolsContext> = {}): ToolsContext {
  const logger: Logger = pino({ level: "silent" });
  return {
    logger,
    defaultCity: "München",
    defaultTimezone: "Europe/Berlin",
    ...overrides,
  };
}

/**
 * Convenience: chain a sequence of fetch responses.
 *
 *   globalThis.fetch = mockFetchSequence([
 *     jsonResponse({ results: [{ ... }] }),
 *     jsonResponse({ current: { temperature_2m: 12 } }),
 *   ]);
 */
export function mockFetchSequence(responses: Response[]): typeof globalThis.fetch {
  let i = 0;
  return (async () => {
    const r = responses[i];
    i += 1;
    if (!r) throw new Error(`mockFetchSequence exhausted after ${i - 1} calls`);
    return r;
  }) as typeof globalThis.fetch;
}
