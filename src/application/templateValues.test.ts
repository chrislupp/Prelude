// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
