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

import { describe, expect, it } from "vitest";
import { isDuplicateTemplateName, validateTemplateValues } from "./templateValues";

describe("shared template form validation", () => {
  it("retains the existing duplicate helper's whitespace, case and self behavior", () => {
    expect(isDuplicateTemplateName(" Aero ", ["Aero"])).toBe(true);
    expect(isDuplicateTemplateName("AERO", ["Aero"], "aero")).toBe(false);
    expect(isDuplicateTemplateName(" ", [""])).toBe(false);
    // Existing helper only trims the candidate, not the stored names.
    expect(isDuplicateTemplateName("Aero", [" Aero "])).toBe(false);
  });
  it("validates native form values using the same five kinds and chip constraints", () => {
    expect(validateTemplateValues({ name: "Aero", type: "explicit", inputs: ["x"], outputs: [] }, [])).toEqual([]);
    expect(validateTemplateValues({ name: " ", type: "other", inputs: ["x", "x"], outputs: [""] }, [])).toHaveLength(4);
  });
});
