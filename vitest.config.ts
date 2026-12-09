import { defineConfig } from "vitest/config";

export default defineConfig({
  // The "@/…" imports, from tsconfig.json.
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts", "cli/**/*.test.ts"],
    globalSetup: ["scripts/db/export-setup.ts"],
  },
});
