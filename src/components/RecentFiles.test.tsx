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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";

// The recent list is host-backed and unreachable on the web bridge jsdom
// resolves to, so the two file entry points are stood in for here.
const files = vi.hoisted(() => ({ peek: vi.fn(), read: vi.fn() }));

vi.mock("../utils/diagramFile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../utils/diagramFile")>();
  return {
    ...actual,
    peekDiagramFile: (path: string) => files.peek(path),
    readDiagramFile: (path: string) => files.read(path),
  };
});

import RecentFiles, { shortLocation } from "./RecentFiles";

const DIAGRAM = JSON.stringify({
  disciplines: [{ id: "aero", name: "Aerodynamics", type: "explicit", inputs: ["u"], outputs: ["L"] }],
});

const WING = "/Users/ada/projects/aircraft/wing.json";
const TAIL = "/Users/ada/projects/aircraft/tail.json";

function renderRecent(paths: string[], onOpen = vi.fn()) {
  render(
    <ThemeProvider>
      <DiagramStyleProvider>
        <RecentFiles paths={paths} onOpen={onOpen} />
      </DiagramStyleProvider>
    </ThemeProvider>,
  );
  return onOpen;
}

beforeEach(() => {
  files.peek.mockReset();
  files.read.mockReset();
});

describe("shortLocation", () => {
  it("keeps the last two folders, which are what tell two diagrams apart", () => {
    expect(shortLocation("/Users/ada/projects/aircraft")).toBe("…/projects/aircraft");
  });

  it("leaves a path short enough to fit alone", () => {
    expect(shortLocation("/Users/ada")).toBe("/Users/ada");
    expect(shortLocation("/Users")).toBe("/Users");
  });

  it("has nothing to say about an entry with no path, such as a bookmark", () => {
    expect(shortLocation("")).toBe("");
  });
});

describe("RecentFiles", () => {
  it("renders nothing at all when there are no recent files", () => {
    renderRecent([]);
    expect(screen.queryByTestId("recent-files")).toBeNull();
  });

  it("shows a tile per entry with its name and the tail of its folder", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    renderRecent([WING, TAIL]);

    expect(await screen.findByText("wing.json")).toBeInTheDocument();
    expect(screen.getByText("tail.json")).toBeInTheDocument();
    expect(screen.getAllByText("…/projects/aircraft")).toHaveLength(2);
  });

  it("distinguishes Windows paths by folder while preserving the original paths for opening", async () => {
    const paths = ["C:\\Users\\Pat\\work\\wing.json", "\\\\lab\\share\\archive\\wing.json"];
    files.peek.mockResolvedValue(null);
    const open = renderRecent(paths);
    expect(await screen.findAllByText("wing.json")).toHaveLength(2);
    expect(screen.getByText("…\\Pat\\work")).toBeInTheDocument();
    await userEvent.click(screen.getByText("…\\share\\archive"));
    expect(open).toHaveBeenCalledWith(paths[1]);
  });

  it("draws the diagram as the tile's preview image", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    renderRecent([WING]);

    const img = await screen.findByRole("presentation");
    expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(img.getAttribute("src") ?? "")).toContain("Aerodynamics");
  });

  // "n × n" counts elements, which says nothing about an N2 diagram; the
  // feedback couplings are what an engineer looks for.
  it("counts the model's feedback couplings, and gives no n × n size", async () => {
    const coupled = JSON.stringify({
      disciplines: [
        { id: "a", name: "A", type: "explicit", inputs: ["y"], outputs: ["x"] },
        { id: "b", name: "B", type: "explicit", inputs: ["x"], outputs: ["y"] },
      ],
      connections: [
        { source: "a.x", sink: "b.x" },
        { source: "b.y", sink: "a.y" },
      ],
    });
    files.peek.mockImplementation(async (path: string) => ({ path, content: path === WING ? coupled : DIAGRAM }));
    renderRecent([WING, TAIL]);

    await waitFor(() => expect(screen.getAllByTestId("recent-feedback")).toHaveLength(2));
    const [wing, tail] = screen.getAllByTestId("recent-feedback");
    expect(wing).toHaveTextContent("1 feedback coupling");
    expect(wing.closest("button")?.title).toContain("1 feedback coupling");
    expect(wing.closest("button")).toHaveAccessibleName(/1 feedback coupling/);
    expect(tail!.textContent!.trim()).toBe("");
    expect(screen.getByTestId("recent-files").textContent).not.toMatch(/\d+ × \d+/);
  });

  it("carries the full path on the tooltip, for anyone with a pointer", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    renderRecent([WING]);

    const tile = await screen.findByRole("button");
    expect(tile).toHaveAttribute("title", "wing.json\n/Users/ada/projects/aircraft");
  });

  it("says so when the file is there but holds nothing it can draw", async () => {
    files.peek.mockResolvedValue({ path: WING, content: "not a diagram" });
    renderRecent([WING]);

    expect(await screen.findByTestId("preview-empty")).toBeInTheDocument();
    expect(screen.getByText("No preview")).toBeInTheDocument();
    expect(screen.getByText("wing.json")).toBeInTheDocument();
  });

  it("keeps a tile whose file has gone missing, and marks it as such", async () => {
    files.peek.mockResolvedValue(null);
    const onOpen = renderRecent([WING]);

    expect(await screen.findByTestId("preview-missing")).toBeInTheDocument();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    // The tile is still there to be tapped: previewing never edits the list,
    // and opening it is what drops it and reports the failure.
    await userEvent.click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledWith(WING);
  });

  it("survives a host that throws while reading", async () => {
    files.peek.mockRejectedValue(new Error("permission denied"));
    renderRecent([WING]);

    expect(await screen.findByTestId("preview-missing")).toBeInTheDocument();
  });

  it("previews without promoting entries, so drawing the shelf cannot reorder it", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    renderRecent([WING, TAIL]);

    await waitFor(() => expect(files.peek).toHaveBeenCalledTimes(2));
    expect(files.read).not.toHaveBeenCalled();
  });

  it("hands the chosen path back to the caller", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    const onOpen = renderRecent([WING, TAIL]);

    await userEvent.click(await screen.findByRole("button", { name: /tail\.json/ }));
    expect(onOpen).toHaveBeenCalledWith(TAIL);
  });

  it("offers no delete where the caller cannot delete, as on Recent", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    renderRecent([WING]);
    await screen.findByText("wing.json");
    expect(screen.queryByTestId("recent-delete")).toBeNull();
  });

  it("offers a delete per tile where the caller can, separate from opening", async () => {
    files.peek.mockResolvedValue({ path: WING, content: DIAGRAM });
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    render(
      <ThemeProvider>
        <DiagramStyleProvider>
          <RecentFiles
            paths={[WING, TAIL]}
            onOpen={onOpen}
            onDelete={onDelete}
            deleteTitle={(name) => `Delete “${name}” from iCloud`}
          />
        </DiagramStyleProvider>
      </ThemeProvider>,
    );
    const [, tailDelete] = await screen.findAllByTestId("recent-delete");
    expect(tailDelete).toHaveAttribute("title", "Delete “tail.json” from iCloud");
    await userEvent.click(tailDelete);
    expect(onDelete).toHaveBeenCalledWith(TAIL);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
