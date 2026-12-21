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
