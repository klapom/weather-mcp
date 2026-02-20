# weather-mcp

Open-Meteo Weather MCP Server for Claude Desktop and Claude Code. Get current weather and forecasts via natural language — no API key required.

## Features
- Current weather conditions (temperature, wind, precipitation)
- Hourly and daily forecasts
- Historical weather data
- Supports any location worldwide via coordinates or city name

## Configuration
No API key required — uses the free [Open-Meteo API](https://open-meteo.com/).

## Usage with mcporter
Add to `~/.mcporter/mcporter.json`:
```json
"weather": {
  "command": "node /path/to/weather-mcp/dist/index.js"
}
```
