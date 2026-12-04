import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    fileParallelism: false,
    // Live Supabase/Postgres round-trips can exceed the 5s default
    testTimeout: 30000,
    hookTimeout: 30000
  }
});

