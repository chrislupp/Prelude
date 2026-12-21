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
import { useLayoutEffect } from "react";
import { render, screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavigationProvider, NavigationDocumentGuard } from "../context/NavigationContext";
import { MemoryRouter } from "react-router";
import { N2Data, N2Element } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import type { SavedGroup } from "../utils/savedGroups";
import type { GroupFileJSON } from "../utils/groupSnapshot";

let fileStorage = true;
let library: SavedGroup[] = [];

const createSavedGroup = vi.fn(async (json: GroupFileJSON, name: string, description: string) => {
  const entry: SavedGroup = {
    id: name.toLowerCase().replace(/\W+/g, "_"),
    name,
    description,
    elementCount: 1,
    json,
    content: JSON.stringify(json),
  };
  library = [...library, entry];
  return entry;
});

vi.mock("../utils/savedGroups", async () => {
  const actual = await vi.importActual<typeof import("../utils/savedGroups")>("../utils/savedGroups");
  return {
    ...actual,
    loadSavedGroups: async () => library,
    createSavedGroup: (...args: Parameters<typeof createSavedGroup>) => createSavedGroup(...args),
  };
});

vi.mock("../utils/desktop", async () => {
  const actual = await vi.importActual<typeof import("../utils/desktop")>("../utils/desktop");
  return { ...actual, hasFileStorage: () => fileStorage };
});

const N2Diagram = (await import("./N2Diagram")).default;

function LoadDiagram({ data }: { data: N2Data }) {
  const { setN2Data } = useDiagram();
  useLayoutEffect(() => setN2Data(data), [data, setN2Data]);
  return null;
}

/** The diagram as the provider ends up holding it. */
function Probe() {
  const { n2Data } = useDiagram();
  const describe = (el: N2Element): string =>
    `${el.id}[${el.children.map(describe).join(" ")}]`;
  return (
    <p data-testid="probe">
      {(n2Data?.disciplines ?? []).map(describe).join(",")}|
      {(n2Data?.templates ?? []).map((t) => t.name).join(",")}
    </p>
  );
}

/** A diagram with one group of two coupled disciplines beside a lone element. */
function coupledDiagram(): N2Data {
  const group = new N2Element("Loop", "loop", "group");
  const aero = new N2Element("Aero", "aero", "explicit");
  const struct = new N2Element("Struct", "struct", "explicit");
  aero.addOutput("loads");
  struct.addInput("loads");
  struct.addOutput("mass");
  aero.addConnection("struct", "loads", "loads");
  group.children.push(aero, struct);

  const obj = new N2Element("Objective", "obj", "explicit");
  obj.addInput("mass");
  struct.addConnection("obj", "mass", "mass");

  const data = new N2Data();
  data.disciplines.push(group, obj);
  return data;
}

async function renderDiagram(data: N2Data) {
  const { container } = render(
    <MemoryRouter><NavigationProvider>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider><NavigationDocumentGuard />
            <LoadDiagram data={data} />
            <N2Diagram />
            <Probe />
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </NavigationProvider></MemoryRouter>,
  );
  // Select mode is where structural edits live.
  await act(async () => {
    await userEvent.keyboard("a");
  });
  return container;
}

const saveButtons = (container: HTMLElement) => container.querySelectorAll(".save-group-btn");

async function clickSvg(node: Element) {
  await act(async () => {
    node.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 50, clientY: 50 }));
  });
}

/** Cmd+clicks an element's hit rect, which is what builds a selection. */
async function selectElement(container: HTMLElement, index: number) {
  const handles = container.querySelectorAll(".edit-click-handle");
  await act(async () => {
    handles[index].dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
  });
}

describe("saving a group to the library", () => {
  beforeEach(() => {
    fileStorage = true;
    library = [];
    createSavedGroup.mockClear();
  });

  it("puts a save button on every container, and on nothing else", async () => {
    const container = await renderDiagram(coupledDiagram());

    // One group, one lone element, two members inside the group.
    expect(container.querySelectorAll(".delete-element-btn")).toHaveLength(4);
    expect(saveButtons(container)).toHaveLength(1);
  });

  it("opens the save dialog on the group it belongs to", async () => {
    const container = await renderDiagram(coupledDiagram());

    await clickSvg(saveButtons(container)[0]);

    expect(screen.getByTestId("save-group-backdrop")).toBeInTheDocument();
    expect((screen.getByTestId("save-group-name-input") as HTMLInputElement).value).toBe("Loop");
  });

  it("says what will not come along with it", async () => {
    const container = await renderDiagram(coupledDiagram());

    await clickSvg(saveButtons(container)[0]);

    expect(screen.getByTestId("save-group-summary")).toHaveTextContent("3 elements · 1 connection");
    // struct.mass → obj crosses the boundary.
    expect(screen.getByTestId("dropped-connections-warning")).toHaveTextContent("1 connection");
  });

  it("writes the group, its members and its internal connection", async () => {
    const container = await renderDiagram(coupledDiagram());
    await clickSvg(saveButtons(container)[0]);

    await act(async () => {
      await userEvent.click(screen.getByTestId("confirm-save-group-btn"));
    });

    expect(createSavedGroup).toHaveBeenCalledTimes(1);
    const [json, name] = createSavedGroup.mock.calls[0];
    expect(name).toBe("Loop");
    expect(json.disciplines[0].disciplines?.map((d) => d.id)).toEqual(["aero", "struct"]);
    expect(json.connections).toEqual([{ source: "aero.loads", sink: "struct.loads" }]);
    expect(screen.queryByTestId("save-group-backdrop")).toBeNull();
  });

  it("saves under the name the dialog was given", async () => {
    const container = await renderDiagram(coupledDiagram());
    await clickSvg(saveButtons(container)[0]);

    const nameInput = screen.getByTestId("save-group-name-input");
    await act(async () => {
      await userEvent.clear(nameInput);
      await userEvent.type(nameInput, "Aerostructural Loop");
      await userEvent.click(screen.getByTestId("confirm-save-group-btn"));
    });

    expect(createSavedGroup.mock.calls[0][1]).toBe("Aerostructural Loop");
  });

  it("leaves the diagram alone", async () => {
    const container = await renderDiagram(coupledDiagram());
    const before = screen.getByTestId("probe").textContent;
    await clickSvg(saveButtons(container)[0]);

    await act(async () => {
      await userEvent.click(screen.getByTestId("confirm-save-group-btn"));
    });

    expect(screen.getByTestId("probe").textContent).toBe(before);
  });

  it("offers the save from the selection bar when one group is selected", async () => {
    const container = await renderDiagram(coupledDiagram());
    expect(screen.queryByTestId("save-group-btn")).toBeNull();

    await selectElement(container, 0);

    await act(async () => {
      await userEvent.click(screen.getByTestId("save-group-btn"));
    });
    expect(screen.getByTestId("save-group-backdrop")).toBeInTheDocument();
  });

  it("does not offer it for a selection that is not one group", async () => {
    const container = await renderDiagram(coupledDiagram());

    // The lone element outside the group: nothing to save.
    await selectElement(container, 3);
    expect(screen.queryByTestId("save-group-btn")).toBeNull();

    // The group as well as it: two things are not one group either.
    await selectElement(container, 0);
    expect(screen.queryByTestId("save-group-btn")).toBeNull();
  });

  it("saves the selected group from the keyboard", async () => {
    const container = await renderDiagram(coupledDiagram());
    await selectElement(container, 0);

    await act(async () => {
      await userEvent.keyboard("{Meta>}{Alt>}g{/Alt}{/Meta}");
    });

    expect(screen.getByTestId("save-group-backdrop")).toBeInTheDocument();
  });

  it("keeps ⌘G wrapping rather than saving", async () => {
    const container = await renderDiagram(coupledDiagram());
    await selectElement(container, 3);

    await act(async () => {
      await userEvent.keyboard("{Meta>}g{/Meta}");
    });

    expect(screen.queryByTestId("save-group-backdrop")).toBeNull();
    expect(screen.getByTestId("probe").textContent).toContain("group_1[obj[]]");
  });

  it("offers nothing to save where there is nowhere to save it", async () => {
    fileStorage = false;
    const container = await renderDiagram(coupledDiagram());

    expect(saveButtons(container)).toHaveLength(0);
    await selectElement(container, 0);
    expect(screen.queryByTestId("save-group-btn")).toBeNull();
  });
});

describe("placing a saved group", () => {
  const savedLoop = (): SavedGroup => {
    const json: GroupFileJSON = {
      prelude: { kind: "group", version: 1 },
      templates: [{ id: "aero_t", name: "Aero", type: "explicit", outputs: ["loads"] }],
      disciplines: [
        {
          id: "loop",
          name: "Loop",
          type: "group",
          disciplines: [
            { id: "aero", name: "Aero", type: "explicit", templateId: "aero_t", outputs: ["loads"] },
            { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"] },
          ],
        },
      ],
      connections: [{ source: "aero.loads", sink: "struct.loads" }],
    };
    return { id: "loop", name: "Loop", description: "", elementCount: 3, json, content: JSON.stringify(json) };
  };

  beforeEach(() => {
    fileStorage = true;
    library = [savedLoop()];
  });

  /** Opens the "+" menu the way clicking the canvas affordance does. */
  async function openAddMenu(container: HTMLElement) {
    const add = within(container).getByRole("button", { name: /^Add (first )?element$/ });
    await act(async () => { await userEvent.click(add); });
    return within(screen.getByTestId("add-element-menu"));
  }

  it("offers saved groups in the add menu", async () => {
    const container = await renderDiagram(new N2Data());
    const menu = await openAddMenu(container);

    expect(menu.getByTestId("add-from-group")).toHaveTextContent("Loop");
  });

  it("places the whole group, its members and its type", async () => {
    const container = await renderDiagram(new N2Data());
    const menu = await openAddMenu(container);

    await act(async () => {
      await userEvent.click(menu.getByTestId("add-from-group"));
    });

    expect(screen.getByTestId("probe").textContent).toBe("loop[aero[] struct[]]|Aero");
    expect(screen.queryByTestId("add-element-menu")).toBeNull();
  });

  it("renumbers around what the diagram already has", async () => {
    const container = await renderDiagram(new N2Data());
    await act(async () => {
      await userEvent.click((await openAddMenu(container)).getByTestId("add-from-group"));
    });

    await act(async () => {
      await userEvent.click((await openAddMenu(container)).getByTestId("add-from-group"));
    });

    // The second copy is renamed clear of the first, members included, and the
    // one element type it uses is not copied in twice.
    const probe = screen.getByTestId("probe").textContent!;
    expect(probe).toContain("loop[aero[] struct[]]");
    expect(probe).toContain("loop_1[aero_1[] struct_1[]]");
    expect(probe.endsWith("|Aero")).toBe(true);
  });

  // The selection highlight is a solid rectangle on the element's own bounds,
  // which on a container is the shape of its boundary — a group arriving
  // selected reads as a group drawn with the wrong border.
  it("leaves the selection alone, so the group draws as a group", async () => {
    const container = await renderDiagram(new N2Data());

    await act(async () => {
      await userEvent.click((await openAddMenu(container)).getByTestId("add-from-group"));
    });

    expect(container.querySelectorAll(".select-highlight")).toHaveLength(0);
    expect(screen.queryByTestId("selection-chips")).toBeNull();
  });
});
