// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { spawn } from "node:child_process";
import { resolve } from "node:path";

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

function run(script, args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [script, ...args], { env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${script} exited with code ${code ?? "unknown"}`));
    });
  });
}

await run(resolve("node_modules/electron/install.js"), ["--no"]);
await run(resolve("node_modules/electron-vite/bin/electron-vite.js"), ["dev"]);
