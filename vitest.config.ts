/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const nodeMajor = Number(process.versions.node.split(".")[0]);

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // Main-process tests live beside the code they cover. They mock every
    // Electron API they touch, so the jsdom environment is incidental to them.
    include: ["src/**/*.test.{ts,tsx}", "electron/**/*.test.ts", "scripts/**/*.test.mjs"],
    // Phone presentation is disabled. Keep shared controllers, layout and iPad bridge coverage.
    exclude: [
      ...configDefaults.exclude,
      "src/pages/{N2Diagram.nativeEditor,TypeEditor}.test.tsx",
      "src/hooks/useNative{Canvas,Editor,EditorForms,HomeControls,HomeShelf,Library,Settings,Types}.test.{ts,tsx}",
      "src/platform/prelude{Dialog,Editor,EditorForms,HomeControls,HomeShelf,Library,LibraryAdapter,Settings,SettingsPreview,Types}.test.ts",
    ],
    setupFiles: ["src/setup-tests.ts"],
    // The first test in a file that renders a diagram containing an element
    // pays a one-time cost the others never see: mdo-n2 measures label widths
    // through a canvas 2D context it creates lazily and memoizes in module
    // scope, and jsdom answers that with the native canvas addon, so the call
    // loads the addon and initializes its font stack. Vitest resets modules per
    // file, so every such file pays it once. It is tens of milliseconds on a
    // developer machine and has been measured between 0.7s and 18.5s on the
    // Windows CI runner, which blew the 5s default and failed two tests that
    // are otherwise among the fastest in the suite. Wait longer rather than
    // trade away the real text measurement these tests render with.
    testTimeout: 30000,
    hookTimeout: 30000,
    // Node 25+ defines a process-wide localStorage that collides with the
    // isolated implementation Vitest copies from jsdom into each worker: the
    // global is already there, so the copy is skipped and every read of it
    // answers undefined. Vitest 4 moved the pool options to the top level, and
    // a stale `poolOptions.forks.execArgv` is accepted and ignored rather than
    // rejected — which is exactly how this flag would go missing unnoticed.
    execArgv: nodeMajor >= 25 ? ["--no-experimental-webstorage"] : [],
  },
});
