// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

// Build-time values electron-vite substitutes into the main process. Each is
// read from the environment of `bun run build` / `bun run dev`; see AGENTS.md.
interface ImportMetaEnv {
  /** CloudKit Web Services API token. Without it iCloud is not offered. */
  readonly MAIN_VITE_CLOUDKIT_API_TOKEN?: string;
  /** The sign-in callback registered on that token. */
  readonly MAIN_VITE_CLOUDKIT_CALLBACK_URL?: string;
  /** `development` or `production`; defaults by whether the app is packaged. */
  readonly MAIN_VITE_CLOUDKIT_ENVIRONMENT?: string;
}
