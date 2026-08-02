// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
