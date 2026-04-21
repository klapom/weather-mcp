import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["src/tools/**/*.ts", "src/lib/open-meteo-client.ts"],
      exclude: [
        "src/**/*.test.ts",
        "src/index.ts",
        "src/http_server.ts",
        "src/lib/dual-server.ts",
        "src/lib/http-helpers.ts",
        "src/lib/logger.ts",
        "src/tools/context.ts",
        "src/tools/types.ts",
        "src/tools/index.ts",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
  },
});
