# weather-mcp

Wetter-MCP via Open-Meteo (free, kein API-Key). Drei Tools für aktuelles Wetter, Mehrtages-Vorhersage und Vorhersage für ein konkretes Datum.

## Endpoints

| Surface | URL | Auth |
|---|---|---|
| REST | `http://<host>:32600` | LAN / CF-Access-Token `weather-token` |
| MCP Streamable-HTTP | `http://<host>:33600/mcp` | LAN / CF-Access-Token `weather-token` |
| MCP stdio | `node --env-file=.env dist/index.js` | — (lokaler Prozess für Claude Desktop) |

Pfad-Konvention: `/mcp` ohne trailing slash (Node-SDK — siehe PORT_REGISTRY.md in mcp-platform).
Public hostnames (CF-Tunnel): `api-weather.pommerconsulting.de` (REST), `mcp-weather.pommerconsulting.de` (MCP).

## Tools

| Name | Zweck | Input |
|---|---|---|
| `get_current_weather` | Aktuelles Wetter + heutige stündliche Vorhersage | `{ "city"?: "München" }` |
| `get_forecast` | Mehrtages-Vorhersage (1–7 Tage) | `{ "city"?: "München", "days"?: 3 }` |
| `get_weather_for_date` | Vorhersage für ein konkretes Datum (innerhalb 7 Tage) | `{ "city"?: "München", "date": "2026-04-25" }` |

`city` ist optional — fällt auf `DEFAULT_CITY` (env, default „München") zurück.

## Beispiel-Calls (REST)

```bash
# aktuelles Wetter
curl -fsS -X POST http://localhost:32600/tools/get_current_weather \
  -H "Content-Type: application/json" -d '{"city":"Hamburg"}'

# 5-Tages-Vorhersage
curl -fsS -X POST http://localhost:32600/tools/get_forecast \
  -H "Content-Type: application/json" -d '{"city":"Berlin","days":5}'

# Wetter für Datum
curl -fsS -X POST http://localhost:32600/tools/get_weather_for_date \
  -H "Content-Type: application/json" -d '{"city":"München","date":"2026-04-25"}'
```

## Beispiel-Call (MCP Streamable-HTTP)

```bash
pnpm dlx @modelcontextprotocol/inspector http://localhost:33600/mcp
```

## Config

Alle Werte via Env-Variablen (siehe `.env.example`). Hierarchie: systemd `Environment=` > `.env` > Code-Default (ADR-010).

## Deployment

```bash
pnpm build
cp systemd/weather-mcp.service ~/.config/systemd/user/
# Alte Unit entfernen (Migration 2026-04-21):
systemctl --user disable --now weather-mcp-http.service 2>/dev/null || true
rm -f ~/.config/systemd/user/weather-mcp-http.service
systemctl --user daemon-reload
systemctl --user enable --now weather-mcp.service
systemctl --user status weather-mcp.service
```
