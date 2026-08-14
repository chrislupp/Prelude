// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const nodeMajor = Number(process.versions.node.split(".")[0]);

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // Main-process tests live beside the code they cover. They mock every
    // Electron API they touch, so the jsdom environment is incidental to them.
    include: ["src/**/*.test.{ts,tsx}", "electron/**/*.test.ts"],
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
