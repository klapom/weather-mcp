import { randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Logger } from "pino";
import { parseJsonBody, readBody, sendJson } from "./http-helpers.js";

export type ToolResult = { content: Array<{ type: "text"; text: string }> };

export type RestHandler = (args: Record<string, unknown>) => Promise<ToolResult>;

export type DualServerConfig = {
  name: string;
  version: string;
  host: string;
  restPort: number;
  mcpPort: number;
  toolNames: string[];
  restHandlers: Record<string, RestHandler>;
  buildMcpServer: () => McpServer;
  logger: Logger;
};

export type DualServerHandles = {
  start: () => Promise<void>;
  stop: () => Promise<void>;
};

export function createDualServer(config: DualServerConfig): DualServerHandles {
  const {
    name,
    version,
    host,
    restPort,
    mcpPort,
    toolNames,
    restHandlers,
    buildMcpServer,
    logger,
  } = config;
  const log = logger.child({ component: "dual-server" });

  const restServer = createHttpServer(async (req, res) => {
    const method = req.method ?? "GET";
    const rawUrl = req.url ?? "/";
    const url = rawUrl.split("?")[0] ?? "/";
    try {
      if (method === "GET" && (url === "/" || url === "/health")) {
        sendJson(res, 200, {
          service: name,
          version,
          status: "ok",
          tools: toolNames,
          mcpEndpoint: `http://${host}:${mcpPort}/mcp`,
        });
        return;
      }
      if (method === "GET" && url === "/tools") {
        sendJson(res, 200, { tools: toolNames });
        return;
      }
      if (method === "POST" && url.startsWith("/tools/")) {
        const toolName = url.slice("/tools/".length);
        const handler = restHandlers[toolName];
        if (!handler) {
          sendJson(res, 404, { ok: false, error: `Unknown tool: ${toolName}` });
          return;
        }
        const raw = await readBody(req);
        let args: Record<string, unknown>;
        try {
          args = parseJsonBody(raw);
        } catch (err) {
          sendJson(res, 400, {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
          return;
        }
        const result = await handler(args);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }
      sendJson(res, 404, { ok: false, error: "Not found", method, url });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.error({ method, url, err }, "REST error");
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: msg });
    }
  });

  const mcpSessions = new Map<string, StreamableHTTPServerTransport>();

  const mcpHttpServer = createHttpServer(async (req, res) => {
    const url = req.url ?? "/";
    const path = url.split("?")[0];
    if (path !== "/mcp" && path !== "/") {
      sendJson(res, 404, {
        ok: false,
        error: "Not found. Use /mcp for MCP Streamable-HTTP.",
      });
      return;
    }
    try {
      const sid = (req.headers["mcp-session-id"] ?? req.headers["x-mcp-session-id"]) as
        | string
        | undefined;
      let transport = sid ? mcpSessions.get(sid) : undefined;
      if (!transport) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (newSid) => {
            if (transport) mcpSessions.set(newSid, transport);
          },
        });
        const t = transport;
        t.onclose = () => {
          if (t.sessionId) mcpSessions.delete(t.sessionId);
        };
        const srv = buildMcpServer();
        await srv.connect(transport);
      }
      await transport.handleRequest(req, res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log.error({ err }, "MCP error");
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: msg });
    }
  });

  return {
    start: async () => {
      await new Promise<void>((resolve) => {
        restServer.listen(restPort, host, () => {
          log.info({ host, port: restPort }, "REST surface listening");
          resolve();
        });
      });
      await new Promise<void>((resolve) => {
        mcpHttpServer.listen(mcpPort, host, () => {
          log.info({ host, port: mcpPort, path: "/mcp" }, "MCP Streamable-HTTP surface listening");
          resolve();
        });
      });
    },
    stop: async () => {
      log.info("shutting down");
      restServer.close();
      mcpHttpServer.close();
      for (const [sid, t] of mcpSessions) {
        try {
          t.onclose = undefined;
          mcpSessions.delete(sid);
        } catch {
          // ignore
        }
      }
    },
  };
}
