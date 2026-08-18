// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { N2Template } from "mdo-n2";
import { elementTypeChoices, filterLibrary } from "./useTemplateLibrary";
import type { LibraryEntry } from "./useTemplateLibrary";

const tmpl = (id: string, name: string, type = "explicit") => new N2Template(id, name, type);

const saved = (id: string, name: string, type?: string): LibraryEntry => ({
  template: tmpl(id, name, type),
  source: "saved",
});

const builtin = (id: string, name: string, type?: string): LibraryEntry => ({
  template: tmpl(id, name, type),
  source: "builtin",
});

const names = (choices: ReturnType<typeof elementTypeChoices>) =>
  choices.map((c) => `${c.source}:${c.template.name}`);

describe("elementTypeChoices", () => {
  it("puts the diagram's own types ahead of the catalog", () => {
    const choices = elementTypeChoices(
      [tmpl("t1", "Mine")],
      [builtin("b1", "AAA Builtin"), saved("s1", "ZZZ Saved")],
    );

    // Source orders the catalog only among equal names; otherwise it is by name.
    expect(names(choices)).toEqual(["diagram:Mine", "builtin:AAA Builtin", "saved:ZZZ Saved"]);
  });

  it("keeps diagram types in document order and sorts the catalog by name", () => {
    const choices = elementTypeChoices(
      [tmpl("t2", "Zebra"), tmpl("t1", "Apple")],
      [builtin("b2", "Beta"), builtin("b1", "Alpha")],
    );

    expect(names(choices)).toEqual([
      "diagram:Zebra",
      "diagram:Apple",
      "builtin:Alpha",
      "builtin:Beta",
    ]);
  });

  it("drops a library type the diagram already defines", () => {
    // Picking either row would link to the same diagram type, so only one shows.
    const choices = elementTypeChoices([tmpl("snopt", "SNOPT", "driver")], [builtin("builtin_snopt", "SNOPT", "driver")]);

    expect(names(choices)).toEqual(["diagram:SNOPT"]);
  });

  it("lets a saved type shadow a built-in of the same name", () => {
    const choices = elementTypeChoices([], [builtin("builtin_snopt", "SNOPT"), saved("snopt", "SNOPT")]);

    expect(names(choices)).toEqual(["saved:SNOPT"]);
  });

  it("does not confuse types that merely share a name prefix", () => {
    const choices = elementTypeChoices([tmpl("t1", "Aero")], [builtin("b1", "Aerodynamics")]);

    expect(names(choices)).toEqual(["diagram:Aero", "builtin:Aerodynamics"]);
  });

  it("survives an empty diagram and an empty library", () => {
    expect(elementTypeChoices([], [])).toEqual([]);
    expect(names(elementTypeChoices([], [builtin("b1", "Only")]))).toEqual(["builtin:Only"]);
    expect(names(elementTypeChoices([tmpl("t1", "Only")], []))).toEqual(["diagram:Only"]);
  });
});

describe("filterLibrary", () => {
  const library = [builtin("b1", "Alpha", "driver"), saved("s1", "Beta", "solver")];

  it("narrows to one element type", () => {
    expect(filterLibrary(library, "driver", "")).toHaveLength(1);
    expect(filterLibrary(library, "driver", "")[0]!.template.name).toBe("Alpha");
  });

  it("narrows by name, case-insensitively and ignoring surrounding space", () => {
    expect(filterLibrary(library, "all", "  bet ")[0]!.template.name).toBe("Beta");
    expect(filterLibrary(library, "all", "ALPHA")[0]!.template.name).toBe("Alpha");
  });

  it("applies both at once", () => {
    expect(filterLibrary(library, "driver", "beta")).toEqual([]);
  });
});
