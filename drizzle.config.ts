import { defineConfig } from "drizzle-kit";

// After a change in src/models, "npm run migration" writes the SQL for it. The
// server runs new files in "drizzle" when it starts.
export default defineConfig({
  dialect: "mysql",
  schema: "./src/models/*.model.ts",
  out: "./drizzle",
  casing: "snake_case",
});
