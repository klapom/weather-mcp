# Test fixtures

Legt Beispiel-Responses externer APIs als JSON-Dateien ab. Wird von Tests via
`import fixture from "./__fixtures__/<name>.json" with { type: "json" }` geladen.

Konvention:

- **Ein Fixture pro API-Call**, nicht pro Test (damit Tests teilen können)
- Dateiname reflektiert die Upstream-Ressource, nicht den Testfall:
  `open-meteo-geocode-muenchen.json`, nicht `test-case-1.json`
- Fixtures sind **echte Upstream-Responses** (einmal curlen, committen). Kein
  handgeschriebenes Approximations-Geschwurbel.
- Nie Secrets in Fixtures — Request-Header/Body-API-Keys vor dem Committen
  entfernen.

Bei > 20 Fixtures: Unterordner nach Upstream gliedern (`__fixtures__/open-meteo/`,
`__fixtures__/places/` etc.).
