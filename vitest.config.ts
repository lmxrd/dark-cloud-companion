import { defineConfig } from "vitest/config";

export default defineConfig({
  // The "@/…" imports, from tsconfig.json.
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.test.ts", "cli/**/*.test.ts"],
    globalSetup: ["cli/db/export-setup.ts"],
  },
});
