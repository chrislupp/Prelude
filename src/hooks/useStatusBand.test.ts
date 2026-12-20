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
import { statusBand } from "./useStatusBand";

describe("statusBand", () => {
  it("is null where nothing stands in the top band", () => {
    expect(statusBand([], 669)).toBeNull();
  });

  // The unfolded iPhone Duo in portrait, as UIKit reports it
  it("reaches in from the side the status items hold", () => {
    expect(statusBand([{ x: 525, y: 0, width: 144, height: 82 }], 669)).toEqual({ height: 82, left: 0, right: 144 });
    expect(statusBand([{ x: 0, y: 0, width: 120, height: 54 }], 669)).toEqual({ height: 54, left: 120, right: 0 });
  });

  it("takes the farthest reach of several items on each side", () => {
    const items = [
      { x: 20, y: 10, width: 60, height: 30 },
      { x: 560, y: 0, width: 109, height: 82 },
      { x: 600, y: 0, width: 40, height: 50 },
    ];
    expect(statusBand(items, 669)).toEqual({ height: 82, left: 80, right: 109 });
  });

  // A Dynamic Island splits the band into two strips too short to hold a row
  it("is null where an item stands across the middle", () => {
    expect(statusBand([{ x: 280, y: 11, width: 126, height: 37 }], 669)).toBeNull();
  });
});
