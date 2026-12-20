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
