// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { validateInput, convert } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { serializeN2Data, applyExtraFields } from "./diagramFile";
import type { N2DataWithViews, N2ElementWithTab } from "./diagramFile";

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
