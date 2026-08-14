// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, expect, it } from "vitest";
import { assertSafeFileId } from "./safeFileId";

describe("assertSafeFileId", () => {
  it("accepts IDs safe for app-managed filenames", () => {
    expect(assertSafeFileId("a_template-2")).toBe("a_template-2");
  });

  it.each(["", "../outside", "nested/id", "name.json", "spaces are unsafe"])("rejects unsafe ID %j", (id) => {
    expect(() => assertSafeFileId(id)).toThrow("Template IDs");
  });
});
