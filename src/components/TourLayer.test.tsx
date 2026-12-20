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

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import TourLayer from "./TourLayer";
import { editorTourSteps } from "../tutorials/editorTour";

/** jsdom lays nothing out, so each piece of the editor is given a box. */
function placed(el: HTMLElement | null, left: number, top: number, width: number, height: number) {
  if (!el) return;
  el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
}

/**
 * The editor's chrome as the tour finds it: the document chip, the column
 * toolbar, the view pill. `overflow` puts Settings and the rest in More.
 */
function Editor({ overflow = false }: { overflow?: boolean }) {
  const labels = overflow
    ? ["Pan", "Edit", "Edit connections", "Edit processes", "Export", "Problems"]
    : ["Types", "Pan", "Edit", "Edit connections", "Edit processes", "Export", "Problems", "Settings"];
  return (
    <div>
      <div data-testid="document-chip" ref={(el) => placed(el, 16, 16, 300, 44)}>
        <button aria-label="Home" title="Home" ref={(el) => placed(el, 20, 20, 36, 36)} />
        {["Undo", "Redo"].map((label, i) => (
          <button key={label} aria-label={label} title={label} ref={(el) => placed(el, 200 + i * 38, 20, 36, 36)} />
        ))}
      </div>
      <div data-testid="toolbar">
        {labels.map((label, i) => (
          <button key={label} aria-label={label} title={label} ref={(el) => placed(el, 20, 120 + i * 38, 36, 36)} />
        ))}
        {overflow && (
          <div>
            <button data-testid="toolbar-more" aria-label="More" title="More" ref={(el) => placed(el, 20, 400, 36, 36)} />
          </div>
        )}
      </div>
      <div data-testid="view-controls" ref={(el) => placed(el, 16, 700, 240, 40)} />
    </div>
  );
}

async function frame() {
  await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined))));
}

afterEach(() => vi.restoreAllMocks());

describe("TourLayer", () => {
  it("starts a hands-on task only on Try it, keeping Skip separate", async () => {
    const onTask = vi.fn(), onEnd = vi.fn();
    render(<><Editor /><TourLayer automatic onEnd={onEnd} onTask={onTask}
      steps={() => [{ id: "task", title: "Connect", targets: ['[aria-label="Edit connections"]'], body: "Wire lift" }]} /></>);
    await frame();
    fireEvent.click(screen.getByText("Skip Tour"));
    expect(onEnd).toHaveBeenCalledOnce();
    expect(onTask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Try it"));
    expect(onTask).toHaveBeenCalledOnce();
  });

  it("walks the controls that are on screen, and the count says how many", async () => {
    render(<><Editor /><TourLayer steps={editorTourSteps} onEnd={() => {}} /></>);
    await frame();
    // No diagram is drawn here, so that step is left out of the count
    expect(screen.getByTestId("tour-count")).toHaveTextContent("1 / 12");
    expect(screen.getByRole("dialog")).toHaveAccessibleName("The open model");
    // The plate takes focus, not Next, so no tooltip comes up unasked
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("tour-end"));
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByRole("dialog")).toHaveAccessibleName(/^Pan/);
    expect(screen.getByTestId("tour-count")).toHaveTextContent("2 / 12");
  });

  it("offers a way Home and a hands-on edit from the practice tour", async () => {
    const onHome = vi.fn(), onPractice = vi.fn();
    render(<><Editor /><TourLayer steps={editorTourSteps} automatic onEnd={() => {}} onHome={onHome} onPractice={onPractice} /></>);
    await frame();
    expect(screen.getByText(/Skip Tour keeps the practice wing open/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Go to Home"));
    expect(onHome).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByTestId("tour-next"));
    fireEvent.click(screen.getByText("Try editing Aerodynamics"));
    expect(onPractice).toHaveBeenCalledOnce();
  });

  it("lights the control the step is about", async () => {
    render(<><Editor /><TourLayer steps={editorTourSteps} onEnd={() => {}} /></>);
    await frame();
    fireEvent.click(screen.getByTestId("tour-next"));
    const spot = screen.getByTestId("tour-spotlight");
    // Pan follows Types, with the spotlight extending 6px past each edge.
    expect(spot.getAttribute("x")).toBe("14");
    expect(spot.getAttribute("y")).toBe(String(120 + 38 - 6));
    expect(spot.getAttribute("width")).toBe("48");
  });

  it("lights the pair of buttons a step covers together", async () => {
    render(<><Editor /><TourLayer steps={editorTourSteps} onEnd={() => {}} /></>);
    await frame();
    for (let i = 0; i < 5; i++) fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("dialog")).toHaveAccessibleName(/^Undo and Redo/);
    expect(screen.getByTestId("tour-spotlight").getAttribute("width")).toBe(String(36 + 38 + 12));
  });

  it("lights More for a control the toolbar has moved into it, and says so", async () => {
    render(<><Editor overflow /><TourLayer steps={editorTourSteps} onEnd={() => {}} /></>);
    await frame();
    for (let i = 0; i < 12 && !/^Save/.test(screen.getByRole("heading").textContent ?? ""); i++) {
      fireEvent.click(screen.getByTestId("tour-next"));
    }
    expect(screen.getByRole("heading")).toHaveTextContent(/^Save/);
    expect(screen.getByRole("dialog")).toHaveTextContent("Practice diagrams stay temporary");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("it is under More");
    expect(screen.getByTestId("tour-spotlight").getAttribute("y")).toBe(String(16 - 6));
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByRole("heading")).toHaveTextContent(/^Types/);
    expect(screen.getByRole("dialog")).toHaveTextContent("it is under More");
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByRole("heading")).toHaveTextContent(/^Settings/);
    expect(screen.getByRole("dialog")).toHaveTextContent("it is under More");
    expect(screen.getByTestId("tour-spotlight").getAttribute("y")).toBe(String(400 - 6));
  });

  it("goes back, and not before the first step", async () => {
    render(<><Editor /><TourLayer steps={editorTourSteps} onEnd={() => {}} /></>);
    await frame();
    expect(screen.getByTestId("tour-back")).toBeDisabled();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByTestId("tour-count")).toHaveTextContent("1 / 12");
  });

  it("ends on Escape, on End Tour, and on Done", async () => {
    const onEnd = vi.fn();
    render(<><Editor /><TourLayer steps={editorTourSteps} onEnd={onEnd} /></>);
    await frame();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByTestId("tour-end"));
    for (let i = 0; i < 11; i++) fireEvent.click(screen.getByTestId("tour-next"));
    expect(screen.getByTestId("tour-next")).toHaveTextContent("Done");
    fireEvent.click(screen.getByTestId("tour-next"));
    expect(onEnd).toHaveBeenCalledTimes(3);
  });

  it("offers Skip, not End, when it started by itself", async () => {
    render(<><Editor /><TourLayer steps={editorTourSteps} automatic onEnd={() => {}} /></>);
    await frame();
    expect(screen.getByTestId("tour-end")).toHaveTextContent("Skip Tour");
    expect(screen.getByTestId("tour-end")).toHaveAttribute("title", expect.stringMatching(/^Skip the tour/));
  });

  it("keeps the editor's shortcuts from firing underneath it", async () => {
    const editorKey = vi.fn();
    document.addEventListener("keydown", editorKey);
    render(<><Editor /><TourLayer steps={editorTourSteps} onEnd={() => {}} /></>);
    await frame();
    fireEvent.keyDown(document, { key: "c" });
    fireEvent.keyDown(document, { key: "z", metaKey: true });
    document.removeEventListener("keydown", editorKey);
    expect(editorKey).not.toHaveBeenCalled();
  });

  it("ends at once when none of the editor's chrome is drawn", async () => {
    const onEnd = vi.fn();
    render(<TourLayer steps={editorTourSteps} onEnd={onEnd} />);
    await frame();
    expect(onEnd).toHaveBeenCalled();
  });
});
