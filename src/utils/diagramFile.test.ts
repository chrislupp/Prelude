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

import { describe, it, expect, beforeEach, vi } from "vitest";
import { validateInput, convert } from "mdo-n2";
import type { N2Input } from "mdo-n2";

// In-memory stand-in for the ~/.prelude tree behind the desktop bridge, for the
// recent-list tests below. The serialization tests touch none of it.
const store = vi.hoisted(() => ({ files: new Map<string, string>(), dirs: new Set<string>(), fileStorage: true }));

vi.mock("./desktop", () => ({
  hasFileStorage: () => store.fileStorage,
  canExportDocuments: () => false,
  exportDocument: async () => null,
  saveDialog: async () => null,
  openDialog: async () => null,
  openRecent: async () => null,
  homeDir: async () => "/home/u",
  appDataDir: async () => "/home/u/.prelude",
  join: async (...parts: string[]) => parts.join("/"),
  exists: async (path: string) => store.files.has(path) || store.dirs.has(path),
  mkdir: async (path: string) => {
    store.dirs.add(path);
  },
  readDir: async () => [],
  remove: async (path: string) => {
    store.files.delete(path);
  },
  readTextFile: async (path: string) => {
    const content = store.files.get(path);
    if (content === undefined) throw new Error(`ENOENT: ${path}`);
    return content;
  },
  writeTextFile: async (path: string, contents: string) => {
    store.files.set(path, contents);
  },
}));

import { serializeN2Data, applyExtraFields, addRecentFile, forgetCloudRecents, loadRecentFiles, removeRecentFile } from "./diagramFile";
import type { N2DataWithViews, N2ElementWithTab } from "./diagramFile";
import { setTemplateMetadata, templateMetadata } from "./templateMetadata";
import { elementVersion, setElementVersion } from "./elementVersion";

const RECENT_FILE = "/home/u/.prelude/recent.json";

const sample: N2Input & { processes?: { steps: string[]; arrow?: boolean }[] } = {
  templates: [{ id: "aero_tmpl", name: "Aero", type: "explicit", inputs: ["x"], outputs: ["L"] }],
  disciplines: [
    { id: "opt", name: "Optimizer", type: "driver", outputs: ["x"] },
    { id: "aero", name: "Aerodynamics", templateId: "aero_tmpl" },
    {
      id: "grp",
      name: "Group",
      type: "group",
      disciplines: [{ id: "struct", name: "Structures", type: "explicit", inputs: ["L"], outputs: ["u"] }],
    },
  ],
  connections: [
    { source: "opt.x", sink: "aero.x" },
    { source: "aero.L", sink: "struct.L" },
  ],
};

describe("serializeN2Data", () => {
  it("round-trips a diagram through serialize → validate → convert", () => {
    const { data } = convert(sample);
    const json = serializeN2Data(data);

    expect(validateInput(json).valid).toBe(true);

    const { data: data2, warnings } = convert(json as N2Input);
    expect(warnings).toEqual([]);

    expect(data2.disciplines.map((d) => d.id)).toEqual(["opt", "aero", "grp"]);
    expect(data2.disciplines[2].children.map((c) => c.id)).toEqual(["struct"]);
    expect(data2.templates.map((t) => t.id)).toEqual(["aero_tmpl"]);
    expect(data2.disciplines[1].templateId).toBe("aero_tmpl");

    const aero = data2.disciplines[1];
    expect(aero.conn).toHaveLength(1);
    expect(aero.conn[0]).toMatchObject({ targetElementId: "struct", outputName: "L", inputName: "L" });
    const opt = data2.disciplines[0];
    expect(opt.conn[0]).toMatchObject({ targetElementId: "aero", outputName: "x", inputName: "x" });
  });

  it("round-trips processes via applyExtraFields", () => {
    const { data } = convert(sample);
    data.addProcess(["opt", "aero", "struct"], true);

    const json = serializeN2Data(data);
    expect(json.processes).toEqual([{ steps: ["opt", "aero", "struct"], arrow: true }]);

    const { data: data2 } = convert(json as N2Input);
    applyExtraFields(data2, json);
    expect(data2.processes).toEqual([{ steps: ["opt", "aero", "struct"], arrow: true }]);
  });

  it("omits empty optional fields", () => {
    const { data } = convert({ disciplines: [{ id: "a", name: "A", type: "explicit" }] });
    const json = serializeN2Data(data);
    expect(json).toEqual({ disciplines: [{ id: "a", name: "A", type: "explicit" }] });
  });
});

describe("imported discipline metadata", () => {
  const solvers = {
    nonlinear: { name: "Newton", options: { maxiter: 25, search: { bounds: [0, 1] } } },
    linear: { name: "GMRES", options: { restart: false } },
  };
  const input: N2Input = {
    disciplines: [{
      id: "loop", name: "Loop", type: "group", solvers,
      disciplines: [{
        id: "aero", name: "Aero", type: "explicit", classifier: "analysis",
        aliases: [{ from: "lift", to: "L" }],
      }],
    }],
  };

  function open(json: N2Input) {
    const { data } = convert(json);
    applyExtraFields(data, json);
    return data;
  }

  it("keeps aliases, classifiers and both solver definitions without duplicating injected children", () => {
    const data = open(input);
    const saved = serializeN2Data(data);
    expect(saved).toEqual(input);
    expect(saved.disciplines[0].solvers?.nonlinear?.options).not.toBe(solvers.nonlinear.options);
    const reopened = open(JSON.parse(JSON.stringify(saved)));
    expect(reopened.disciplines[0].children.map(el => el.id)).toEqual(["loop_nl_solver", "loop_l_solver", "aero"]);
    expect(serializeN2Data(reopened)).toEqual(input);
  });

  it("rejects an explicit element whose id conflicts with an injected solver", () => {
    expect(() => open({
      disciplines: [...input.disciplines, { id: "loop_l_solver", name: "Other", type: "explicit" }],
    })).toThrow(/Duplicate element id.*loop_l_solver/);
  });

  it("keeps edits to imported solvers and never recreates a deleted solver", () => {
    const data = open(input);
    const children = data.disciplines[0].children;
    children.shift();
    children[0].name = "Direct";
    const saved = serializeN2Data(data);
    expect(saved.disciplines[0].solvers).toEqual({ linear: { ...solvers.linear, name: "Direct" } });
    expect(open(saved).disciplines[0].children.map(el => el.name)).toEqual(["Direct", "Aero"]);
  });

  it("keeps the order, ports and options of a moved solver across saves", () => {
    const data = open(input);
    const children = data.disciplines[0].children;
    const solver = children.shift()!;
    solver.addOutput("x");
    children.push(solver);
    const saved = serializeN2Data(data);
    const reopened = open(saved);
    expect(reopened.disciplines[0].children.map(el => el.id)).toEqual(["loop_l_solver", "aero", "loop_nl_solver"]);
    expect(reopened.disciplines[0].children[2].outputs).toEqual(["x"]);
    expect(saved.disciplines[0].disciplines?.[1]).toMatchObject({
      solverDefinition: { kind: "nonlinear", options: solvers.nonlinear.options },
    });
    expect(serializeN2Data(reopened)).toEqual(saved);
  });
});

describe("collapsed state", () => {
  it("serializes the collapsed flag and round-trips it", () => {
    const { data } = convert(sample);
    data.disciplines[2].collapsed = true;
    const json = serializeN2Data(data);

    expect(json.disciplines[2].collapsed).toBe(true);
    expect(json.disciplines[0].collapsed).toBeUndefined();
    expect(validateInput(json).valid).toBe(true);

    const { data: data2 } = convert(json as N2Input);
    expect(data2.disciplines[2].collapsed).toBe(true);
  });

  it("omits the flag for expanded containers", () => {
    const { data } = convert(sample);
    const json = serializeN2Data(data);
    expect(json.disciplines[2].collapsed).toBeUndefined();
  });
});

describe("group tab anchor persistence", () => {
  it("round-trips a non-default anchor through serialize → convert + applyExtraFields", () => {
    const { data } = convert(sample);
    const grp = data.disciplines[2] as N2ElementWithTab;
    grp.tabAnchor = "bottom-right";

    const json = serializeN2Data(data);
    expect(validateInput(json).valid).toBe(true);
    expect((json.disciplines[2] as unknown as Record<string, unknown>).tabAnchor).toBe("bottom-right");

    const { data: data2 } = convert(json as N2Input);
    applyExtraFields(data2, json);
    expect((data2.disciplines[2] as N2ElementWithTab).tabAnchor).toBe("bottom-right");
  });

  it("omits the default top-left anchor and drops invalid values on load", () => {
    const { data } = convert(sample);
    (data.disciplines[2] as N2ElementWithTab).tabAnchor = "top-left";
    const json = serializeN2Data(data);
    expect((json.disciplines[2] as unknown as Record<string, unknown>).tabAnchor).toBeUndefined();

    const { data: data2 } = convert(sample);
    applyExtraFields(data2, {
      disciplines: [{ id: "grp", tabAnchor: "middle-of-nowhere" }, { id: "aero", tabAnchor: "right" }],
    });
    expect((data2.disciplines[2] as N2ElementWithTab).tabAnchor).toBeUndefined();
    // aero is not a group — anchor ignored
    expect((data2.disciplines[1] as N2ElementWithTab).tabAnchor).toBeUndefined();
  });
});

describe("element type metadata persistence", () => {
  it("round-trips a type's origin, authors, license, and versions through a saved file", () => {
    const { data } = convert(sample);
    const meta = { origin: "github.com/org/aero", authors: ["Ada Lovelace", "Alan Turing"], license: "Apache-2.0", versions: ["1.0", "2.0"], defaultVersion: "1.0" };
    setTemplateMetadata(data.templates[0], meta);

    const text = JSON.stringify(serializeN2Data(data));
    const json = JSON.parse(text);
    expect(validateInput(json).valid).toBe(true);
    expect(json.templates[0]).toMatchObject(meta);

    const { data: data2 } = convert(json as N2Input);
    applyExtraFields(data2, json);
    expect(templateMetadata(data2.templates[0])).toEqual(meta);
  });

  it("round-trips a type's origin through serialize → convert + applyExtraFields", () => {
    const { data } = convert(sample);
    setTemplateMetadata(data.templates[0], { origin: "github.com/org/aero" });

    const json = serializeN2Data(data);
    expect(validateInput(json).valid).toBe(true);
    expect((json.templates![0] as unknown as Record<string, unknown>).origin).toBe("github.com/org/aero");

    const { data: data2 } = convert(json as N2Input);
    applyExtraFields(data2, json);
    expect(templateMetadata(data2.templates[0]).origin).toBe("github.com/org/aero");
  });

  it("writes no metadata for a type without any", () => {
    const { data } = convert(sample);
    const written = serializeN2Data(data).templates![0];
    expect(["origin", "authors", "license"].filter((k) => k in written)).toEqual([]);
  });
});

describe("element version persistence", () => {
  const versioned = () => {
    const { data } = convert(sample);
    setTemplateMetadata(data.templates[0], { versions: ["1.0", "2.0"] });
    return data;
  };

  it("round-trips the version an element chose", () => {
    const data = versioned();
    const aero = data.disciplines[1];
    setElementVersion(aero, "1.0", data.templates[0]);

    const json = JSON.parse(JSON.stringify(serializeN2Data(data)));
    expect(validateInput(json).valid).toBe(true);
    expect(json.disciplines[1].version).toBe("1.0");
    expect(json.disciplines[1].versionSource).toBe("chosen");

    const { data: data2 } = convert(json as N2Input);
    applyExtraFields(data2, json);
    expect(elementVersion(data2.disciplines[1])).toBe("1.0");
  });

  it("writes the version an element following its type uses, and that it follows it", () => {
    const data = versioned();
    expect(serializeN2Data(data).disciplines[1]).toMatchObject({ version: "2.0", versionSource: "latest" });

    setTemplateMetadata(data.templates[0], { defaultVersion: "1.0" });
    expect(serializeN2Data(data).disciplines[1]).toMatchObject({ version: "1.0", versionSource: "default" });
  });

  it("reopens such an element still following its type, not pinned to what was written", () => {
    const json = JSON.parse(JSON.stringify(serializeN2Data(versioned())));
    const { data } = convert(json as N2Input);
    applyExtraFields(data, json);
    expect(elementVersion(data.disciplines[1])).toBe("");

    setTemplateMetadata(data.templates[0], { versions: ["1.0", "2.0", "3.0"] });
    expect(serializeN2Data(data).disciplines[1]).toMatchObject({ version: "3.0", versionSource: "latest" });
  });

  it("writes unspecified for an element whose type lists no versions, and nothing for one with no type", () => {
    const { data } = convert(sample);
    const json = serializeN2Data(data);
    expect(json.disciplines[1]).toMatchObject({ version: "unspecified", versionSource: "unspecified" });
    expect("version" in json.disciplines[0]).toBe(false);
    expect("versionSource" in json.disciplines[0]).toBe(false);
  });

  it("takes a hand-written version with no source as a choice", () => {
    const json = JSON.parse(JSON.stringify(serializeN2Data(versioned())));
    json.disciplines[1] = { ...json.disciplines[1], version: "1.0" };
    delete json.disciplines[1].versionSource;
    const { data } = convert(json as N2Input);
    applyExtraFields(data, json);
    expect(elementVersion(data.disciplines[1])).toBe("1.0");
  });

  it("drops a version the element's type does not list", () => {
    const json = JSON.parse(JSON.stringify(serializeN2Data(versioned())));
    json.disciplines[1].version = "9.9";
    json.disciplines[0].version = "1.0"; // the optimizer follows no type at all

    const { data } = convert(json as N2Input);
    applyExtraFields(data, json);
    expect(elementVersion(data.disciplines[1])).toBe("");
    expect(elementVersion(data.disciplines[0])).toBe("");
  });
});

describe("saved views persistence", () => {
  it("round-trips views through serialize → convert + applyExtraFields", () => {
    const { data } = convert(sample);
    (data as N2DataWithViews).views = [
      { id: "view_1", name: "Overview", transform: { k: 1.5, x: -20, y: 30 }, collapsedIds: ["grp"] },
    ];

    const json = serializeN2Data(data);
    expect(json.views).toHaveLength(1);
    expect(validateInput(json).valid).toBe(true);

    const { data: data2 } = convert(json as N2Input);
    applyExtraFields(data2, json);
    expect((data2 as N2DataWithViews).views).toEqual([
      { id: "view_1", name: "Overview", transform: { k: 1.5, x: -20, y: 30 }, collapsedIds: ["grp"] },
    ]);
  });

  it("drops malformed view entries on load", () => {
    const { data } = convert(sample);
    applyExtraFields(data, {
      disciplines: [],
      views: [
        { id: "ok", name: "Fine", transform: { k: 1, x: 0, y: 0 }, collapsedIds: [] },
        { id: "bad", name: "No transform", collapsedIds: [] },
        { id: 5, name: "Bad id", transform: { k: 1, x: 0, y: 0 }, collapsedIds: [] },
      ],
    });
    expect((data as N2DataWithViews).views?.map((v) => v.id)).toEqual(["ok"]);
  });
});

describe("recent files", () => {
  beforeEach(() => {
    store.files.clear();
    store.dirs.clear();
    store.dirs.add("/home/u/.prelude");
    store.fileStorage = true;
  });

  it("drops a stale entry and leaves the rest in order", async () => {
    await addRecentFile("/d/one.json");
    await addRecentFile("/d/two.json");
    await addRecentFile("/d/three.json");
    expect(await loadRecentFiles()).toEqual(["/d/three.json", "/d/two.json", "/d/one.json"]);

    await removeRecentFile("/d/two.json");

    expect(await loadRecentFiles()).toEqual(["/d/three.json", "/d/one.json"]);
    expect(JSON.parse(store.files.get(RECENT_FILE)!)).toEqual(["/d/three.json", "/d/one.json"]);
  });

  it("leaves the list untouched when the entry is not in it", async () => {
    await addRecentFile("/d/one.json");
    const before = store.files.get(RECENT_FILE);

    await removeRecentFile("/d/missing.json");

    expect(store.files.get(RECENT_FILE)).toBe(before);
    expect(await loadRecentFiles()).toEqual(["/d/one.json"]);
  });

  it("writes nothing on a host without file storage", async () => {
    store.fileStorage = false;
    await removeRecentFile("/d/one.json");
    expect(store.files.has(RECENT_FILE)).toBe(false);
  });

  // Signing out of a cloud takes its diagrams off Recent, and only those.
  it("forgets one cloud's diagrams and keeps the files", async () => {
    await addRecentFile("/d/one.json");
    await addRecentFile("cloud:icloud:Wing:rec-1");
    await addRecentFile("/d/two.json");
    await addRecentFile("cloud:icloud:Tail:rec-2");

    await forgetCloudRecents("icloud");

    expect(await loadRecentFiles()).toEqual(["/d/two.json", "/d/one.json"]);
  });

  it("leaves the list untouched when the cloud has nothing in it", async () => {
    await addRecentFile("/d/one.json");
    const before = store.files.get(RECENT_FILE);
    await forgetCloudRecents("icloud");
    expect(store.files.get(RECENT_FILE)).toBe(before);
  });
});
