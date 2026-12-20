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
