// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { CloseGuard } from "./closeGuard";

describe("CloseGuard", () => {
  it("lets a window with nothing unsaved close", () => {
    expect(new CloseGuard().close()).toBe("allow");
  });

  it("prompts once for unsaved changes and holds repeated closes meanwhile", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "wing.json");
    expect(guard.close()).toBe("prompt");
    expect(guard.close()).toBe("hold");
    expect(guard.documentName).toBe("wing.json");
  });

  it("closes the window once the renderer has saved or discarded", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "wing.json");
    guard.close();
    expect(guard.answer("save")).toBeNull();
    expect(guard.resolve(true)).toBe("close");
    expect(guard.close()).toBe("allow");
  });

  it("resumes a quit once approved", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "wing.json");
    guard.beginQuit();
    guard.close();
    expect(guard.resolve(true)).toBe("quit");
  });

  it("abandons the quit on cancel, so a later close only closes the window", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "wing.json");
    guard.beginQuit();
    guard.close();
    expect(guard.answer("cancel")).toBe("stay");
    expect(guard.close()).toBe("prompt");
    expect(guard.resolve(true)).toBe("close");
  });

  it("stays open and asks again when the save didn't happen", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "");
    guard.close();
    expect(guard.resolve(false)).toBe("stay");
    expect(guard.close()).toBe("prompt");
    expect(guard.documentName).toBe("Untitled");
  });

  it("lets an approved window go without asking", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "wing.json");
    guard.approve();
    expect(guard.close()).toBe("allow");
  });

  it("forgets the unsaved state when the renderer is replaced", () => {
    const guard = new CloseGuard();
    guard.setDocument(true, "wing.json");
    guard.close();
    guard.reset();
    expect(guard.close()).toBe("allow");
  });
});
