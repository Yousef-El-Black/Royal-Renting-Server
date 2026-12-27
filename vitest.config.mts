import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      JWT_SECRET: "test-only-secret-with-enough-characters",
      DATA_ENCRYPTION_KEY: "test-only-key-with-enough-characters",
    },
    // The first run downloads a MongoDB binary for mongodb-memory-server.
    hookTimeout: 180_000,
    testTimeout: 20_000,
  },
});
