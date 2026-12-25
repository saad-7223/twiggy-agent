import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["dotenv/config"], // loads DATABASE_URL from .env
    testTimeout: 30_000,           // database calls go over the network to Neon
  },
});
