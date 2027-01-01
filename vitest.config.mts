import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      JWT_SECRET: "test-only-secret-with-enough-characters",
      DATA_ENCRYPTION_KEY: "test-only-key-with-enough-characters",
    },
    // Needs a MySQL or MariaDB server. DB_HOST, DB_PORT, DB_USER and
    // DB_PASSWORD say where it is, and the user must be able to create databases.
    setupFiles: ["test/database.ts"],
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
});
