// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { uniqueTemplateName, slugTemplateId } from "./templateNaming";
import { assertSafeFileId } from "./safeFileId";

describe("uniqueTemplateName", () => {
  it("returns the name unchanged when it is free", () => {
    expect(uniqueTemplateName("Aero", [])).toBe("Aero");
    expect(uniqueTemplateName("Aero", ["Struct"])).toBe("Aero");
  });

  it("suffixes with an incrementing counter when taken", () => {
    expect(uniqueTemplateName("Aero", ["Aero"])).toBe("Aero (2)");
    expect(uniqueTemplateName("Aero", ["Aero", "Aero (2)"])).toBe("Aero (3)");
  });

  it("skips gaps rather than reusing a taken suffix", () => {
    expect(uniqueTemplateName("Aero", ["Aero", "Aero (3)"])).toBe("Aero (2)");
  });
});

describe("slugTemplateId", () => {
  it("slugs a display name into a filename-safe id", () => {
    expect(slugTemplateId("Generic Explicit", [])).toBe("generic_explicit");
    expect(slugTemplateId("  Aero-Solver!  ", [])).toBe("aero_solver");
  });

  it("suffixes with an incrementing counter when taken", () => {
    expect(slugTemplateId("Generic Explicit", ["generic_explicit"])).toBe("generic_explicit_2");
    expect(slugTemplateId("Generic Explicit", ["generic_explicit", "generic_explicit_2"])).toBe(
      "generic_explicit_3",
    );
  });

  it("falls back to 'template' when the name has no usable characters", () => {
    expect(slugTemplateId("!!!", [])).toBe("template");
    expect(slugTemplateId("", [])).toBe("template");
  });

  it("always produces an id that is safe as a filename", () => {
    for (const name of ["Generic Explicit", "!!!", "../escape", "Aero (2)", "ÄÖÜ"]) {
      expect(() => assertSafeFileId(slugTemplateId(name, []))).not.toThrow();
    }
  });
});
