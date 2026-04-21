# weather-mcp

Wetter-MCP via [Open-Meteo](https://open-meteo.com/) — free, kein API-Key. Drei Tools: aktuelles Wetter, Mehrtages-Vorhersage, Vorhersage für ein konkretes Datum. Track-A-Service in der Pommer-MCP-Landschaft.

Dual-Surface-Architektur nach dem gemeinsamen Template-Pattern (`~/projects/00-scaffolding/service-template-ts/`):

- REST auf `LISTEN_PORT=32600` für Hermes + curl
- MCP Streamable-HTTP auf `MCP_PORT=33600/mcp` für Claude Code / Web
- MCP stdio (`dist/index.js`) für Claude Desktop

Alle drei Surfaces teilen **eine** Tool-Definition pro Tool (Tools-as-Data, ADR-006).

## Stack

pnpm · tsup · vitest · biome · zod · pino · `@modelcontextprotocol/sdk` ≥ 1.12. Node 22+ ESM-only.

## Quickstart

```bash
pnpm install
cp .env.example .env       # anpassen, chmod 600
pnpm dev                   # tsx watch, REST + MCP-HTTP lokal
# Smoke:
curl http://localhost:32600/health
curl -X POST http://localhost:32600/tools/get_current_weather -d '{"city":"Hamburg"}'
pnpm mcp:inspect           # MCP-Inspector gegen stdio-Entry
```

## Scripts

| Script | Zweck |
|---|---|
| `pnpm dev` | tsx watch, HTTP-Surfaces |
| `pnpm build` | tsup-Bundle nach `dist/` |
| `pnpm start` | dual HTTP aus `dist/` |
| `pnpm start:stdio` | stdio-Entry aus `dist/` |
| `pnpm test` / `test:coverage` | vitest (Gate ≥ 80 %) |
| `pnpm lint` / `lint:fix` | biome |
| `pnpm typecheck` | tsc --noEmit |
| `pnpm mcp:inspect` | MCP-Inspector gegen stdio |

## Struktur

```
weather-mcp/
├── src/
│   ├── index.ts                      # stdio entry (Claude Desktop)
│   ├── http_server.ts                # dual REST + MCP-HTTP entry
│   ├── lib/
│   │   ├── dual-server.ts            # createDualServer factory
│   │   ├── http-helpers.ts           # sendJson/readBody/parseJsonBody
│   │   ├── logger.ts                 # pino + PII-Scrubber
│   │   ├── open-meteo-client.ts      # API client (geocode + forecast)
│   │   └── open-meteo-client.test.ts
│   ├── tools/
│   │   ├── index.ts                  # registerTools + buildRestHandlers
│   │   ├── context.ts                # ToolsContext (logger, DEFAULT_CITY/TZ)
│   │   ├── types.ts                  # ToolDef<S>
│   │   ├── get-current-weather.{ts,test.ts}
│   │   ├── get-forecast.{ts,test.ts}
│   │   └── get-weather-for-date.{ts,test.ts}
│   └── test-utils.ts                 # jsonResponse/errorResponse/mockFetchSequence/testContext
├── systemd/weather-mcp.service       # ADR-009-konform
├── .env.example
├── SKILL.md
└── package.json / tsconfig.json / tsup.config.ts / vitest.config.ts / biome.json
```

## Deployment

```bash
pnpm build
cp systemd/weather-mcp.service ~/.config/systemd/user/
# Alte Unit abschalten (Migration 2026-04-21):
systemctl --user disable --now weather-mcp-http.service 2>/dev/null || true
rm -f ~/.config/systemd/user/weather-mcp-http.service
systemctl --user daemon-reload
systemctl --user enable --now weather-mcp.service
systemctl --user status weather-mcp.service
```

## Referenzen

- `~/projects/mcp-platform/docs/adr/` — ADRs 005 (Surfaces), 006 (Tools-as-Data), 009 (systemd), 010 (Config)
- `~/projects/mcp-platform/docs/inventory/PORT_REGISTRY.md` — Port-Registry
- `~/projects/mcp-platform/docs/runbooks/service-migration-playbook.md` — Migrations-Playbook
