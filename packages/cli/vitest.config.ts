import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Test against the library's source, so a stale dist/ can never hide a change.
    alias: {
      "@wingbackcloud/background-remover": fileURLToPath(
        new URL("../background-remover/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
