import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    testTimeout: 240000,
    hookTimeout: 30000,
    fileParallelism: false,
    include: [
      "tests/application-package/*.test.ts",
      "src/lib/__tests__/application-package-*.test.ts",
      "src/lib/__tests__/approved-career-context.test.ts",
      "src/lib/__tests__/cover-letter-input.test.ts",
      "src/lib/__tests__/career-facts.test.ts",
      "src/lib/__tests__/ai-model-boundary.test.ts",
    ],
  },
});
