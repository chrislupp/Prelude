// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useCompactLayout } from "./useCompactLayout";
import { mockCompact } from "./mockCompact";

describe("useCompactLayout", () => {
  let mock: ReturnType<typeof mockCompact> | null = null;
  afterEach(() => {
    mock?.restore();
    mock = null;
  });

  it("is false where matchMedia is missing", () => {
    const original = window.matchMedia;
    // @ts-expect-error -- simulating a host without matchMedia
    delete window.matchMedia;
    const { result } = renderHook(() => useCompactLayout());
    expect(result.current).toBe(false);
    window.matchMedia = original;
  });

  it("follows the screen as it folds and unfolds", () => {
    mock = mockCompact(false);
    const { result } = renderHook(() => useCompactLayout());
    expect(result.current).toBe(false);
    act(() => mock!.set(true));
    expect(result.current).toBe(true);
    act(() => mock!.set(false));
    expect(result.current).toBe(false);
  });
});
