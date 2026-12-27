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
import { heroMotion } from "../src/lib/heroMotion";

test("the opening stays readable as the tiles begin to fall", () => {
  const opening = heroMotion(0.15);
  expect(opening.exit).toBe(0);
  expect(opening.fall).toBeGreaterThan(0);
  expect(opening.spread).toBe(1);
});

test("connections draw only after the elements reach the diagonal", () => {
  for (let step = 0; step <= 100; step++) {
    const { spread, connect, points } = heroMotion(step / 100);
    if (spread > 0) expect(connect).toBe(0);
    if (points > 0) expect(connect).toBeGreaterThan(0);
  }
  expect(heroMotion(1)).toEqual({ exit: 1, fall: 1, spread: 0, fade: 0, connect: 1, points: 1 });
});
