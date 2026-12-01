import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./ui/src/test-setup.ts"],
    include: ["ui/**/*.test.{ts,tsx}", "tests/**/*.test.ts"],
    globals: false,
    // React's production build has no `act`; a shell exporting NODE_ENV=production would load it.
    env: { NODE_ENV: "test" },
    // Agent worktrees under .claude/ hold their own copies of the tests.
    exclude: [...configDefaults.exclude, ".claude/**"],
  },
});
