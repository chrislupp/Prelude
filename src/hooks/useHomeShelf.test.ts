// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import { describe, expect, it } from "vitest";
import { recoveryDetail } from "./useHomeShelf";

describe("recoveryDetail", () => {
  it("sends the time a recovery was saved as an ISO 8601 instant, not a locale string", () => {
    expect(recoveryDetail("2026-12-04T17:10:52.000Z")).toBe("2026-12-04T17:10:52.000Z");
    expect(recoveryDetail("2026-12-04T12:10:52-05:00")).toBe("2026-12-04T17:10:52.000Z");
  });

  it("passes a stamp that names no instant through unchanged", () => {
    expect(recoveryDetail("not a time")).toBe("not a time");
  });
});
