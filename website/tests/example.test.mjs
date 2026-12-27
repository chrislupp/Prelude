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

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { convert, validateInput } from "mdo-n2";
import wing from "../static/examples/wing.json";
import solvedWing from "../src/data/wing-solver.json";

test("the example download opens without repairs and matches the file format guide", () => {
  expect(validateInput(wing).valid).toBe(true);
  expect(convert(wing).warnings).toEqual([]);

  const guide = readFileSync(new URL("../docs/file-format.md", import.meta.url), "utf8");
  const example = guide.split("```json")[1].split("```")[0];
  expect(JSON.parse(example)).toEqual(wing);
});

test("the solver example routes displacement through the solver and returns to it", () => {
  expect(validateInput(solvedWing).valid).toBe(true);
  const { data, warnings } = convert(solvedWing);
  expect(warnings).toEqual([]);
  expect(data.findElement("struct").conn).toContainEqual(
    expect.objectContaining({ outputName: "displacement", targetElementId: "solver" }),
  );
  expect(data.findElement("solver").conn).toContainEqual(
    expect.objectContaining({ outputName: "displacement", targetElementId: "aero" }),
  );
  expect(solvedWing.processes[0].steps).toEqual(["solver", "aero", "struct", "solver"]);
});
