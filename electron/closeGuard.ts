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

/**
 * Holds a window's close while its diagram has unsaved changes, and decides
 * what follows the user's answer. Kept free of Electron so the decisions can
 * be tested; `main.ts` wires it to the window and the prompt.
 *
 * Quitting closes every window first, so holding the close is also what holds
 * a quit. Whether the close came from a quit is remembered here, because once
 * the renderer approves, a quit has to be resumed rather than just the window
 * closed — on macOS closing the last window leaves the app running.
 */

/** What the user chose at the unsaved-changes prompt. */
export type CloseChoice = "save" | "discard" | "cancel";

/** What the window's close event should do. */
export type CloseDecision =
  /** Let it close. */
  | "allow"
  /** Hold it and ask the user. */
  | "prompt"
  /** Hold it; a prompt is already up. */
  | "hold";

/** What to do once the renderer has acted on the answer. */
export type CloseResolution = "close" | "quit" | "stay";

export class CloseGuard {
  private edited = false;
  private name = "Untitled";
  private pending = false;
  private approved = false;
  private quitting = false;

  /** The renderer's report of whether its diagram has unsaved changes. */
  setDocument(edited: boolean, name: string): void {
    this.edited = edited;
    this.name = name || "Untitled";
  }

  get documentName(): string {
    return this.name;
  }

  /** The app is quitting: once approved, the quit resumes. */
  beginQuit(): void {
    this.quitting = true;
  }

  close(): CloseDecision {
    if (this.approved || !this.edited) return "allow";
    if (this.pending) return "hold";
    this.pending = true;
    return "prompt";
  }

  /**
   * The user answered the prompt. Cancel ends it here — the quit is abandoned
   * too, or a later click on the close button would quit the app. Save and
   * discard go to the renderer, which reports back through `resolve`.
   */
  answer(choice: CloseChoice): CloseResolution | null {
    if (choice !== "cancel") return null;
    return this.resolve(false);
  }

  /** The renderer saved or discarded (proceed) or the save didn't happen. */
  resolve(proceed: boolean): CloseResolution {
    this.pending = false;
    if (!proceed) {
      this.quitting = false;
      return "stay";
    }
    this.approved = true;
    return this.quitting ? "quit" : "close";
  }

  /**
   * Lets the window go without asking: the user has already confirmed (an
   * update install), or there is no renderer left to hold changes.
   */
  approve(): void {
    this.approved = true;
    this.pending = false;
  }

  /** A new renderer starts with nothing unsaved until it says otherwise. */
  reset(): void {
    this.edited = false;
    this.pending = false;
  }
}
