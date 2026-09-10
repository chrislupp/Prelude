// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { numberedElementId } from "./elementNaming";

describe("numberedElementId", () => {
  it("starts at 1 even when nothing is taken", () => {
    expect(numberedElementId("DOE", [])).toBe("doe_1");
  });

  it("takes the lowest free number", () => {
    expect(numberedElementId("DOE", ["doe_1"])).toBe("doe_2");
    expect(numberedElementId("DOE", ["doe_1", "doe_2"])).toBe("doe_3");
    // A gap is reused rather than skipped past.
    expect(numberedElementId("DOE", ["doe_2"])).toBe("doe_1");
  });

  it("ignores ids that only share the base", () => {
    expect(numberedElementId("DOE", ["doe", "doe_x", "doerly_1"])).toBe("doe_1");
  });

  it("slugs the name the way an id is written", () => {
    expect(numberedElementId("Aero Solver!", [])).toBe("aero_solver_1");
    expect(numberedElementId("  Genetic Algorithm  ", [])).toBe("genetic_algorithm_1");
  });

  it("falls back to a usable base when the name slugs to nothing", () => {
    // No modal opens on this path, so an empty id could not be reported.
    expect(numberedElementId("!!!", [])).toBe("element_1");
    expect(numberedElementId("", ["element_1"])).toBe("element_2");
  });
});
