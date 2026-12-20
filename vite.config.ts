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

// Web/Capacitor renderer build. The desktop build stays in
// electron.vite.config.ts; the two share src/ and index.html but nothing else.

import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Capacitor serves the bundle from capacitor://localhost, so 'self' already
// covers it. This is deliberately tighter than the Electron policy: there is no
// electron-vite dev server to reach, so the ws: entries are dropped entirely.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`;

// viewport-fit=cover lets the diagram reach under the rounded corners and home
// indicator; the safe-area insets in index.css keep the chrome clear of them.
// Page zoom is disabled so Safari's pinch does not fight d3.zoom on the canvas.
const VIEWPORT_META =
  '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover, user-scalable=no" />';

/**
 * Rewrites the two meta tags that must differ between hosts. Throws rather than
 * silently no-oping: a missed CSP replacement would ship the desktop policy,
 * which permits ws://localhost, inside the app shell.
 */
function webShellMeta(): Plugin {
  return {
    name: "prelude-web-shell-meta",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const withCsp = html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, CSP_META);
        if (withCsp === html) {
          throw new Error("web shell: could not find the Content-Security-Policy meta tag in index.html");
        }

        const withViewport = withCsp.replace(/<meta\s+name="viewport"[\s\S]*?\/>/, VIEWPORT_META);
        if (withViewport === withCsp) {
          throw new Error("web shell: could not find the viewport meta tag in index.html");
        }

        return withViewport;
      },
    },
  };
}

export default defineConfig({
  root: ".",
  plugins: [react(), tailwindcss(), webShellMeta()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: { input: "index.html" },
  },
});
