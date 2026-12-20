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
