// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.clupp.prelude",
  appName: "Prelude",
  // Produced by `bun run build:web`, not the Electron build in out/.
  webDir: "dist",
  ios: {
    // The diagram canvas paints its own background; a white flash between the
    // launch screen and first paint reads as a stutter on a dark theme.
    backgroundColor: "#0b0e14",
    // "never", not "always". Prelude is a fixed, full-screen canvas: the shell
    // is `h-screen` and clears the status bar and home indicator itself with
    // the safe-area margins in index.css. "always" insets the web view's scroll
    // view by that same safe area on top of that, so a viewport-height layout
    // no longer fits its own scroll view and the whole document scrolls —
    // double-counting the inset and dragging the anchored chrome off-edge.
    contentInset: "never",
    // Left off deliberately. Enabling it does make a trackpad pinch do
    // something, but the wrong thing: WKWebView scales the whole interface,
    // toolbar included. PreludeViewController observes the pinch natively and
    // routes it to the diagram instead.
    zoomEnabled: false,
  },
};

export default config;
