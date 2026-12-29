import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// jsdom + Testing Library. The views run against the in-memory channels of src/rooms/demoRooms.ts.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // Real stylesheets, so that a test can assert what they do to the shipped markup.
    css: true,
  },
});
