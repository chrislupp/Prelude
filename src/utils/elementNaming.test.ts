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
