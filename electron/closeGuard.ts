// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
