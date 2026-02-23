import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "../shared"),
    },
  },
  test: {
    testTimeout: 120_000, // 2 min — on-chain txs are slow
    hookTimeout: 60_000,
    globals: true,
    include: ["e2e/**/*.test.ts"],
  },
});
