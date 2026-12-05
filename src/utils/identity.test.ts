// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, expect, it, vi } from "vitest";
import { createIdentity } from "./identity";

describe("compatible cryptographic identities", () => {
  it("uses randomUUID when available", () => {
    const randomUUID = vi.fn(() => "secure-uuid");
    vi.stubGlobal("crypto", { randomUUID });
    try {
      expect(createIdentity()).toBe("secure-uuid");
      expect(randomUUID).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("generates distinct UUID v4 identities using getRandomValues alone on HTTP LAN origins", () => {
    const getRandomValues = vi.fn(crypto.getRandomValues.bind(crypto));
    vi.stubGlobal("crypto", { getRandomValues });
    try {
      const ids = Array.from({ length: 1000 }, createIdentity);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))).toBe(true);
      expect(getRandomValues).toHaveBeenCalledTimes(ids.length);
      expect(getRandomValues.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
      expect(getRandomValues.mock.calls[0][0]).toHaveLength(16);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
