// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";

/**
 * A question the native shell asks with its own alert, in place of the web
 * view's `window.confirm`, which can only say "Cancel / OK".
 *
 * - `unsavedChanges` — leaving a diagram with unsaved changes: Save, Discard
 *   Changes, or Cancel.
 * - `discardRecovery` — throwing away a recovered diagram: Discard or Cancel.
 *
 * The shell builds the alert's words itself; only the diagram's name crosses.
 */
export type NativeDialogRequest =
  | { kind: "unsavedChanges"; name: string }
  | { kind: "discardRecovery"; name: string };
export type NativeDialogChoice = "save" | "discard" | "cancel";

export interface PreludeDialogPlugin {
  /** Whether this shell presents the alerts: the phone idiom only (`PreludePresentationGate`). */
  available(): Promise<{ available: boolean }>;
  ask(request: NativeDialogRequest): Promise<{ choice: NativeDialogChoice }>;
}

export const PreludeDialog = registerPlugin<PreludeDialogPlugin>("PreludeDialog");

/** The choices each question can be answered with; anything else is read as Cancel. */
const CHOICES: Record<NativeDialogRequest["kind"], readonly NativeDialogChoice[]> = {
  unsavedChanges: ["save", "discard", "cancel"],
  discardRecovery: ["discard", "cancel"],
};

export interface NativeDialogTransport {
  /** Synchronous, so a decision that the shell cannot take stays in its event turn, as `window.confirm` does. */
  available(): boolean;
  /** Null when the shell could not present the alert; the caller then asks the way it always has. */
  ask(request: NativeDialogRequest): Promise<NativeDialogChoice | null>;
}

/**
 * Asks the shell once whether it presents these alerts. Until it has answered,
 * and wherever it says no (iPad), `available()` is false, so the page keeps
 * `window.confirm` exactly as before.
 */
export function createDialogTransport(plugin: PreludeDialogPlugin = PreludeDialog): NativeDialogTransport {
  let available = false;
  void Promise.resolve()
    .then(() => plugin.available())
    .then((value) => { available = value?.available === true; })
    .catch(() => { available = false; });
  return {
    available: () => available,
    async ask(request) {
      if (!available || (request.kind !== "unsavedChanges" && request.kind !== "discardRecovery") || typeof request.name !== "string") return null;
      try {
        const value = await plugin.ask({ kind: request.kind, name: request.name.slice(0, 500) });
        const choice = value?.choice;
        return CHOICES[request.kind].includes(choice) ? choice : "cancel";
      } catch {
        return null;
      }
    },
  };
}
