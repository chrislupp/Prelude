// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
