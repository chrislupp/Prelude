import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const nodeMajor = Number(process.versions.node.split(".")[0]);

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/setup-tests.ts"],
    poolOptions: {
      forks: {
        // Node 25+ defines a process-wide localStorage that collides with the
        // isolated implementation Vitest copies from jsdom into each worker.
        execArgv: nodeMajor >= 25 ? ["--no-experimental-webstorage"] : [],
      },
    },
  },
});
