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

import { describe, it, expect } from "vitest";
import { convert, N2Data, N2Template } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import {
  snapshotGroup,
  instantiateGroup,
  remapGroupIds,
  isGroupFile,
  parseGroupFile,
  groupFileName,
  groupFileElementCount,
} from "./groupSnapshot";
import type { GroupFileJSON } from "./groupSnapshot";
import { applyExtraFields } from "./diagramFile";
import { walkElements } from "./elementTree";
import { setTemplateMetadata, templateMetadata } from "./templateMetadata";
import { elementVersion, setElementVersion } from "./elementVersion";

/**
 * A diagram with one group holding two coupled disciplines, a third discipline
 * outside it, and connections in both directions across the boundary.
 */
const DIAGRAM: N2Input = {
  templates: [
    { id: "aero_t", name: "Aero", type: "explicit", inputs: ["x"], outputs: ["loads"] },
    { id: "unused_t", name: "Unused", type: "explicit" },
  ],
  disciplines: [
    {
      id: "loop",
      name: "Aerostructural Loop",
      type: "group",
      disciplines: [
        { id: "aero", name: "Aero", type: "explicit", templateId: "aero_t", inputs: ["x", "disp"], outputs: ["loads"] },
        { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp", "mass"] },
      ],
    },
    { id: "obj", name: "Objective", type: "explicit", inputs: ["mass"], outputs: ["f"] },
    { id: "dv", name: "Design Vars", type: "explicit", inputs: [], outputs: ["x"] },
  ],
  connections: [
    { source: "aero.loads", sink: "struct.loads" },
    { source: "struct.disp", sink: "aero.disp" },
    // Crosses the boundary outwards…
    { source: "struct.mass", sink: "obj.mass" },
    // …and inwards.
    { source: "dv.x", sink: "aero.x" },
  ],
};

function load(input: N2Input = DIAGRAM): N2Data {
  const { data } = convert(input);
  applyExtraFields(data, input);
  return data;
}

function snapshot(data: N2Data = load(), id = "loop") {
  const result = snapshotGroup(data, id);
  if (!result) throw new Error("expected a snapshot");
  return result;
}

describe("snapshotGroup", () => {
  it("saves the container and its subtree as a one-element diagram file", () => {
    const { json, elementCount } = snapshot();

    expect(json.prelude).toEqual({ kind: "group", version: 1 });
    expect(json.disciplines).toHaveLength(1);
    expect(json.disciplines[0].id).toBe("loop");
    expect(json.disciplines[0].disciplines?.map((d) => d.id)).toEqual(["aero", "struct"]);
    expect(elementCount).toBe(3);
  });

  it("remaps an imported solver when placing a second copy without losing its options", () => {
    const data = load({
      disciplines: [{
        id: "loop", name: "Loop", type: "group",
        solvers: { nonlinear: { name: "Newton", options: { maxiter: 10 } } },
      }],
    });
    const { json } = snapshot(data);
    expect(groupFileElementCount(json)).toBe(2);
    const copy = instantiateGroup(json, data)!;
    expect(copy.children).toHaveLength(1);
    expect(copy.children[0].id).not.toBe("loop_nl_solver");
    data.disciplines.push(copy);
    expect(snapshot(data, copy.id).json.disciplines[0].disciplines?.[0]).toMatchObject({
      solverDefinition: { kind: "nonlinear", options: { maxiter: 10 } },
    });
  });

  it("keeps the connections inside the group and drops the ones crossing out of it", () => {
    const { json, connectionCount, droppedConnections } = snapshot();

    expect(json.connections).toEqual([
      { source: "aero.loads", sink: "struct.loads" },
      { source: "struct.disp", sink: "aero.disp" },
    ]);
    expect(connectionCount).toBe(2);
    // One out (struct.mass → obj) and one in (dv.x → aero).
    expect(droppedConnections).toBe(2);
  });

  it("keeps the ports of a dropped connection, so it can be rewired after placing", () => {
    const { json } = snapshot();
    const aero = json.disciplines[0].disciplines?.find((d) => d.id === "aero");
    const struct = json.disciplines[0].disciplines?.find((d) => d.id === "struct");

    expect(aero?.inputs).toContain("x");
    expect(struct?.outputs).toContain("mass");
  });

  it("carries only the element types its members are linked to", () => {
    const { json } = snapshot();

    expect(json.templates?.map((t) => t.id)).toEqual(["aero_t"]);
  });

  it("preserves the presentation the group was saved with", () => {
    const data = load();
    const loop = data.disciplines[0];
    loop.collapsed = true;
    (loop as unknown as { tabAnchor: string }).tabAnchor = "bottom-right";

    const { json } = snapshot(data);

    expect(json.disciplines[0].collapsed).toBe(true);
    expect((json.disciplines[0] as unknown as { tabAnchor: string }).tabAnchor).toBe("bottom-right");
  });

  it("saves a nested container whole", () => {
    const data = load({
      disciplines: [
        {
          id: "outer",
          name: "Outer",
          type: "group",
          disciplines: [
            { id: "a", name: "A", type: "explicit", outputs: ["y"] },
            {
              id: "inner",
              name: "Inner",
              type: "partition",
              disciplines: [{ id: "b", name: "B", type: "explicit", inputs: ["y"] }],
            },
          ],
        },
      ],
      connections: [{ source: "a.y", sink: "b.y" }],
    });

    const { json, elementCount, droppedConnections } = snapshot(data, "outer");

    expect(elementCount).toBe(4);
    expect(droppedConnections).toBe(0);
    expect(json.connections).toEqual([{ source: "a.y", sink: "b.y" }]);
    expect(json.disciplines[0].disciplines?.[1].disciplines?.[0].id).toBe("b");
  });

  it("refuses anything without a boundary", () => {
    const data = load();

    expect(snapshotGroup(data, "obj")).toBeNull();
    expect(snapshotGroup(data, "nope")).toBeNull();
  });
});

describe("isGroupFile", () => {
  it("accepts what snapshotGroup writes", () => {
    expect(isGroupFile(snapshot().json)).toBe(true);
  });

  it("rejects a diagram file, however valid", () => {
    expect(isGroupFile({ ...DIAGRAM })).toBe(false);
  });

  it("rejects a group file holding something that is not a container", () => {
    expect(
      isGroupFile({
        prelude: { kind: "group", version: 1 },
        disciplines: [{ id: "a", name: "A", type: "explicit" }],
      }),
    ).toBe(false);
  });

  it("rejects a group file that is not a valid diagram", () => {
    expect(
      isGroupFile({
        prelude: { kind: "group", version: 1 },
        disciplines: [{ id: "g", name: "G", type: "group", disciplines: [{ id: "", name: "", type: "explicit" }] }],
      }),
    ).toBe(false);
  });

  it("rejects junk", () => {
    expect(isGroupFile(null)).toBe(false);
    expect(isGroupFile({ disciplines: [] })).toBe(false);
    expect(parseGroupFile("not json")).toBeNull();
    expect(parseGroupFile(JSON.stringify(DIAGRAM))).toBeNull();
    expect(parseGroupFile(JSON.stringify(snapshot().json))).not.toBeNull();
  });
});

describe("group file summaries", () => {
  it("reads the name and size off the file without loading it", () => {
    const { json } = snapshot();

    expect(groupFileName(json)).toBe("Aerostructural Loop");
    expect(groupFileElementCount(json)).toBe(3);
  });
});

describe("remapGroupIds", () => {
  it("leaves ids alone when nothing is in the way", () => {
    const { json } = snapshot();
    const remapped = remapGroupIds(json, ["something", "else"]);

    expect(remapped.disciplines[0].id).toBe("loop");
    expect(remapped.connections).toEqual(json.connections);
  });

  it("renumbers only the ids that collide, and rewrites their connections", () => {
    const { json } = snapshot();
    const remapped = remapGroupIds(json, ["aero", "loop"]);

    expect(remapped.disciplines[0].id).toBe("aerostructural_loop_1");
    const children = remapped.disciplines[0].disciplines ?? [];
    expect(children.map((d) => d.id)).toEqual(["aero_1", "struct"]);
    expect(remapped.connections).toEqual([
      { source: "aero_1.loads", sink: "struct.loads" },
      { source: "struct.disp", sink: "aero_1.disp" },
    ]);
  });

  it("never renames two members onto the same id", () => {
    const json: GroupFileJSON = {
      prelude: { kind: "group", version: 1 },
      disciplines: [
        {
          id: "g",
          name: "G",
          type: "group",
          disciplines: [
            { id: "a", name: "Same", type: "explicit" },
            { id: "b", name: "Same", type: "explicit" },
          ],
        },
      ],
    };
    const remapped = remapGroupIds(json, ["a", "b"]);
    const ids = (remapped.disciplines[0].disciplines ?? []).map((d) => d.id);

    expect(new Set(ids).size).toBe(2);
    expect(ids).toEqual(["same_1", "same_2"]);
  });

  it("leaves the file's template ids alone — they never enter a diagram", () => {
    const { json } = snapshot();
    const remapped = remapGroupIds(json, ["aero_t", "loop"]);

    expect(remapped.templates?.[0].id).toBe("aero_t");
    expect(remapped.disciplines[0].disciplines?.[0].templateId).toBe("aero_t");
  });
});

describe("instantiateGroup", () => {
  it("rebuilds the group, connections included", () => {
    const { json } = snapshot();
    const target = new N2Data();

    const root = instantiateGroup(json, target)!;

    expect(root.id).toBe("loop");
    expect(root.children.map((c) => c.id)).toEqual(["aero", "struct"]);
    const aero = root.children[0];
    expect(aero.conn.map((c) => [c.sourceElementId, c.outputName, c.targetElementId, c.inputName])).toEqual([
      ["aero", "loads", "struct", "loads"],
    ]);
  });

  it("renumbers around the ids the target diagram already uses", () => {
    const { json } = snapshot();
    const target = load();

    const root = instantiateGroup(json, target)!;

    expect(root.id).toBe("aerostructural_loop_1");
    expect(root.children.map((c) => c.id)).toEqual(["aero_1", "struct_1"]);
    // The rebuilt connections follow the new ids rather than pointing at the
    // diagram's existing elements of the same name.
    expect(root.children[0].conn[0].targetElementId).toBe("struct_1");
  });

  it("reuses an element type the diagram already has, by name", () => {
    const { json } = snapshot();
    const target = new N2Data();
    const existing = new N2Template("aero", "Aero", "explicit");
    existing.inputs = ["x"];
    existing.outputs = ["loads"];
    target.templates.push(existing);

    const root = instantiateGroup(json, target)!;

    expect(target.templates).toHaveLength(1);
    expect(root.children[0].templateId).toBe("aero");
  });

  it("brings in a type the diagram is missing", () => {
    const { json } = snapshot();
    const target = new N2Data();

    const root = instantiateGroup(json, target)!;

    expect(target.templates.map((t) => t.name)).toEqual(["Aero"]);
    expect(root.children[0].templateId).toBe(target.templates[0].id);
  });

  it("restores the tab anchor it was saved with", () => {
    const data = load();
    (data.disciplines[0] as unknown as { tabAnchor: string }).tabAnchor = "left";
    const { json } = snapshot(data);

    const root = instantiateGroup(json, new N2Data())!;

    expect((root as unknown as { tabAnchor?: string }).tabAnchor).toBe("left");
  });

  it("keeps where a member's type comes from", () => {
    const data = load();
    setTemplateMetadata(data.templates[0], { origin: "github.com/org/aero" });
    const { json } = snapshot(data);
    const target = new N2Data();

    instantiateGroup(JSON.parse(JSON.stringify(json)), target);

    expect(templateMetadata(target.templates[0]).origin).toBe("github.com/org/aero");
  });

  it("keeps the version a member chose, unless the diagram's own copy of its type lacks it", () => {
    const data = load();
    setTemplateMetadata(data.templates[0], { versions: ["1.0", "2.0"] });
    const aero = walkElements(data.disciplines).find((e) => e.el.id === "aero")!.el;
    setElementVersion(aero, "1.0", data.templates[0]);
    const { json } = snapshot(data);

    expect(json.disciplines[0].disciplines![0]).toMatchObject({ version: "1.0", versionSource: "chosen" });
    const fresh = instantiateGroup(JSON.parse(JSON.stringify(json)), new N2Data())!;
    expect(elementVersion(fresh.children[0])).toBe("1.0");

    // The target already has its own Aero, which never had a 1.0.
    const target = new N2Data();
    const own = new N2Template("aero", "Aero", "explicit");
    setTemplateMetadata(own, { versions: ["3.0"] });
    target.templates = [own];
    const placed = instantiateGroup(JSON.parse(JSON.stringify(json)), target)!;
    expect(placed.children[0].templateId).toBe("aero");
    expect(elementVersion(placed.children[0])).toBe("");
  });

  it("survives a round trip through JSON text", () => {
    const { json } = snapshot();
    const reread = parseGroupFile(JSON.stringify(json))!;

    const root = instantiateGroup(reread, new N2Data())!;

    expect(walkElements([root]).map((e) => e.el.id)).toEqual(["loop", "aero", "struct"]);
  });

  it("refuses a file that is not a group", () => {
    expect(instantiateGroup({ ...DIAGRAM } as unknown as GroupFileJSON, new N2Data())).toBeNull();
  });
});
