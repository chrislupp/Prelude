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
    act(() => send!({ side: "right", top: 124, bottom: 0, statusItems: [] }));
    expect(result.current).toEqual({ side: "right", systemTop: 124, systemBottom: 0 });
    act(() => send!({ side: "left", top: 60, bottom: 0, statusItems: [] }));
    expect(result.current).toEqual({ side: "left", systemTop: 60, systemBottom: 0 });
  });

  // The folded display in landscape keeps the camera at the strip's foot
  it("follows items held at the foot of the strip", () => {
    const { result } = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 0, bottom: 82, statusItems: [] }));
    expect(result.current).toEqual({ side: "right", systemTop: 0, systemBottom: 82 });
  });

  it("keeps to the same edge, drawn by the app, while the pose has no strip", () => {
    const { result } = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124, bottom: 0, statusItems: [] }));
    act(() => send!({ side: "none", top: 0, bottom: 0, statusItems: [] }));
    expect(result.current).toEqual({ side: "right", systemTop: null, systemBottom: null });
  });

  it("remembers the side for a launch in a pose without the strip", () => {
    const first = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124, bottom: 0, statusItems: [] }));
    first.unmount();
    const { result } = renderHook(() => useBarStrip());
    expect(result.current).toEqual({ side: "right", systemTop: null, systemBottom: null });
  });

  it("hands React the same object while nothing changed", () => {
    const { result } = renderHook(() => useBarStrip());
    act(() => send!({ side: "right", top: 124, bottom: 0, statusItems: [] }));
    const before = result.current;
    act(() => send!({ side: "right", top: 124, bottom: 0, statusItems: [] }));
    expect(result.current).toBe(before);
  });
});
