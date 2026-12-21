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
import { placeAtPoint } from "./viewportPlacement";

const area = { left: 0, top: 0, width: 834, height: 1210 };
const menu = { width: 224, height: 400 };

describe("placeAtPoint", () => {
  it("opens down and to the right where there is room", () => {
    expect(placeAtPoint({ x: 100, y: 100 }, menu, area)).toEqual({ left: 100, top: 100 });
  });

  // The last slot on the diagonal: bottom right, where a menu opened at the
  // point showed a 50pt sliver.
  it("flips to the left of a point near the right edge", () => {
    expect(placeAtPoint({ x: 790, y: 100 }, menu, area)).toEqual({ left: 790 - 224, top: 100 });
  });

  it("flips above a point near the bottom edge", () => {
    expect(placeAtPoint({ x: 100, y: 1100 }, menu, area)).toEqual({ left: 100, top: 700 });
  });

  it("stays inside the margin when a flip would cross the far edge", () => {
    expect(placeAtPoint({ x: 100, y: 300 }, { width: 224, height: 1000 }, area)).toEqual({ left: 100, top: 16 });
    expect(placeAtPoint({ x: 4, y: 4 }, menu, area)).toEqual({ left: 16, top: 16 });
  });

  it("fits what is left above an on-screen keyboard", () => {
    const aboveKeyboard = { left: 0, top: 0, width: 834, height: 760 };
    expect(placeAtPoint({ x: 100, y: 700 }, menu, aboveKeyboard)).toEqual({ left: 100, top: 300 });
  });
});
