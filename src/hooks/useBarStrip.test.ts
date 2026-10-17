// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VerticalBar } from "../utils/desktop";

let send: ((bar: VerticalBar) => void) | null = null;
vi.mock("../utils/desktop", () => ({
  onVerticalBar: (listener: (bar: VerticalBar) => void) => {
    send = listener;
    return () => {
      send = null;
    };
  },
}));

const { useBarStrip, resetBarStrip } = await import("./useBarStrip");

afterEach(() => resetBarStrip());

describe("useBarStrip", () => {
  it("is null on a device that has never shown a strip", () => {
    const { result } = renderHook(() => useBarStrip());
    expect(result.current).toBeNull();
  });

  it("follows the system's strip, beneath its status items", () => {
    const { result } = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124 }));
    expect(result.current).toEqual({ side: "right", systemTop: 124 });
    act(() => send!({ side: "left", top: 60 }));
    expect(result.current).toEqual({ side: "left", systemTop: 60 });
  });

  it("keeps to the same edge, drawn by the app, while the pose has no strip", () => {
    const { result } = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124 }));
    act(() => send!({ side: "none", top: 0 }));
    expect(result.current).toEqual({ side: "right", systemTop: null });
  });

  it("remembers the side for a launch in a pose without the strip", () => {
    const first = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124 }));
    first.unmount();
    const { result } = renderHook(() => useBarStrip());
    expect(result.current).toEqual({ side: "right", systemTop: null });
  });

  it("hands React the same object while nothing changed", () => {
    const { result } = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124 }));
    const before = result.current;
    act(() => send!({ side: "right", top: 124 }));
    expect(result.current).toBe(before);
  });
});
