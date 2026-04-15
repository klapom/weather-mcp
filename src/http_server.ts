/**
 * Combined HTTP server for weather-mcp:
 *   - REST wrapper on LISTEN_PORT (default 32600)
 *   - MCP Streamable-HTTP on MCP_PORT (default 33600, path /mcp)
 *
 * Both surfaces share the same tool definitions from ./tools.ts.
 *
 * Env:
 *   LISTEN_PORT          REST port       (default 32600, legacy HTTP_PORT still honored)
 *   MCP_PORT             MCP HTTP port   (default 33600)
 *   LISTEN_HOST          default 0.0.0.0 (legacy HTTP_HOST honored)
 *   DEFAULT_CITY         default München
 *   DEFAULT_TIMEZONE     default Europe/Berlin
 */
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { TOOL_DEFS, TOOLS_BY_NAME, DEFAULT_CITY, DEFAULT_TZ } from "./tools.js";

const VERSION = "0.2.0";
const REST_PORT = Number(process.env.LISTEN_PORT ?? process.env.HTTP_PORT ?? 32600);
const MCP_PORT = Number(process.env.MCP_PORT ?? 33600);
const HOST = process.env.LISTEN_HOST ?? process.env.HTTP_HOST ?? "0.0.0.0";

// ---------------------- REST surface ----------------------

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

const restServer = createServer(async (req, res) => {
  const method = req.method ?? "GET";
  const rawUrl = req.url ?? "/";
  const url = rawUrl.split("?")[0];
  try {
    if (method === "GET" && (url === "/" || url === "/health")) {
      sendJson(res, 200, {
        service: "weather-mcp-http",
        version: VERSION,
        defaultCity: DEFAULT_CITY,
        defaultTimezone: DEFAULT_TZ,
        tools: Object.keys(TOOLS_BY_NAME),
        mcpEndpoint: `http://${HOST}:${MCP_PORT}/mcp`,
      });
      return;
    }
    if (method === "GET" && url === "/tools") {
      sendJson(res, 200, {
        tools: Object.entries(TOOLS_BY_NAME).map(([name, t]) => ({
          name,
          description: t.description,
          example: t.example,
        })),
      });
      return;
    }
    if (method === "POST" && url.startsWith("/tools/")) {
      const name = url.slice("/tools/".length).split("?")[0];
      const tool = TOOLS_BY_NAME[name];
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
      const result = await tool.call(args);
      sendJson(res, 200, { ok: true, ...result });
      return;
    }
    sendJson(res, 404, { ok: false, error: "Not found", method, url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[weather-mcp-http] REST error ${method} ${url}: ${msg}\n`);
    sendJson(res, 500, { ok: false, error: msg });
  }
});

// ---------------------- MCP Streamable-HTTP surface ----------------------

function buildMcpServer(): McpServer {
  const s = new McpServer({ name: "weather-mcp", version: VERSION });
  for (const t of TOOL_DEFS) {
    s.tool(
      t.name,
      t.description,
      t.shape,
      (t.handler as (args: unknown) => Promise<{ content: Array<{ type: "text"; text: string }> }>),
    );
  }
  return s;
}

// Per-session transport map (Streamable-HTTP spec: one transport per session).
const mcpSessions = new Map<string, StreamableHTTPServerTransport>();

const mcpHttpServer = createServer(async (req, res) => {
  const url = req.url ?? "/";
  const path = url.split("?")[0];
  if (path !== "/mcp" && path !== "/") {
    sendJson(res, 404, { ok: false, error: "Not found. Use /mcp for MCP Streamable-HTTP." });
    return;
  }
  try {
    const sid = (req.headers["mcp-session-id"] ?? req.headers["x-mcp-session-id"]) as string | undefined;
    let transport = sid ? mcpSessions.get(sid) : undefined;

    if (!transport) {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (newSid) => {
          mcpSessions.set(newSid, transport!);
        },
      });
      transport.onclose = () => {
        if (transport!.sessionId) mcpSessions.delete(transport!.sessionId);
      };
      const srv = buildMcpServer();
      await srv.connect(transport);
    }

    await transport.handleRequest(req, res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[weather-mcp-http] MCP error: ${msg}\n`);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: msg });
  }
});

// ---------------------- Startup ----------------------

async function start() {
  restServer.listen(REST_PORT, HOST, () => {
    process.stderr.write(
      `[weather-mcp-http] REST v${VERSION} on ${HOST}:${REST_PORT}  (default city: ${DEFAULT_CITY})\n`,
    );
  });
  mcpHttpServer.listen(MCP_PORT, HOST, () => {
    process.stderr.write(
      `[weather-mcp-http] MCP  v${VERSION} on ${HOST}:${MCP_PORT}/mcp\n`,
    );
  });
}

start().catch((err) => {
  process.stderr.write(
    `[weather-mcp-http] Fatal: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});

const shutdown = (signal: string) => {
  process.stderr.write(`[weather-mcp-http] Shutting down (${signal})...\n`);
  restServer.close();
  mcpHttpServer.close();
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
