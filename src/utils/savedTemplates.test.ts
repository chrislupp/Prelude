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
import { N2Template } from "mdo-n2";

// In-memory stand-in for the ~/.prelude tree behind the desktop bridge.
const fs = new Map<string, string>();
const dirs = new Set<string>();
let fileStorage = true;

vi.mock("./desktop", () => ({
  hasFileStorage: () => fileStorage,
  homeDir: async () => "/home/u",
  // Matches homeDir + the legacy name, so these tests exercise a desktop-shaped
  // host where the store never moved and the migration is a no-op.
  appDataDir: async () => "/home/u/.prelude",
  join: async (...parts: string[]) => parts.join("/"),
  exists: async (path: string) => fs.has(path) || dirs.has(path),
  mkdir: async (path: string) => {
    dirs.add(path);
  },
  readDir: async (path: string) =>
    [...fs.keys()]
      .filter((p) => p.startsWith(`${path}/`))
      .map((p) => ({ name: p.slice(path.length + 1), isDirectory: false })),
  readTextFile: async (path: string) => {
    const content = fs.get(path);
    if (content === undefined) throw new Error(`ENOENT: ${path}`);
    return content;
  },
  writeTextFile: async (path: string, contents: string) => {
    fs.set(path, contents);
  },
  remove: async (path: string) => {
    fs.delete(path);
  },
}));

const {
  loadSavedTemplates,
  saveTemplate,
  deleteSavedTemplate,
  duplicateTemplateToLibrary,
  updateSavedTemplate,
  createSavedTemplate,
} = await import("./savedTemplates");
const { BUILTIN_ELEMENT_TEMPLATES } = await import("./builtinTemplates");
const { slugTemplateId } = await import("./templateNaming");
const { metadataFields, setTemplateMetadata, templateMetadata } = await import("./templateMetadata");

const DIR = "/home/u/.prelude/templates";

/**
 * Stands in for a shipped built-in — frozen the same way, but with fixed content
 * so these assertions stay stable as the shipped set changes. The real shipped
 * entries get their own test below.
 */
function makeBuiltin(): N2Template {
  const tmpl = new N2Template("builtin_generic_explicit", "Generic Explicit", "explicit");
  tmpl.inputs = Object.freeze(["x"]) as string[];
  tmpl.outputs = Object.freeze(["y"]) as string[];
  return Object.freeze(tmpl);
}

const builtin = makeBuiltin();

describe("savedTemplates", () => {
  beforeEach(() => {
    fs.clear();
    dirs.clear();
    fileStorage = true;
  });

  it("saves, reopens and duplicates all version definitions", async () => {
    const versionDefinitions = {
      "1": { inputs: ["alpha"], outputs: ["lift"] },
      "2": { inputs: [], outputs: ["drag"], configuration: {
        options: [{ name: "fast", type: "bool" as const, default: "false" }], variables: [], exclusions: [],
      } },
    };
    await createSavedTemplate({ name: "Flow", type: "explicit", inputs: [], outputs: [],
      versions: ["1", "2"], defaultVersion: "1", versionDefinitions }, []);
    const [flow] = await loadSavedTemplates();
    expect(flow.inputs).toEqual(["alpha"]);
    expect(templateMetadata(flow).versionDefinitions).toEqual(versionDefinitions);
    const copy = await duplicateTemplateToLibrary(flow, [flow]);
    expect(templateMetadata(copy!).versionDefinitions).toEqual(versionDefinitions);
    setTemplateMetadata(copy!, { defaultVersion: "2" });
    expect(copy!.outputs).toEqual(["drag"]);
    expect(flow.outputs).toEqual(["lift"]);
  });

  describe("duplicateTemplateToLibrary", () => {
    it("copies a built-in into the library under a slugged id", async () => {
      const copy = await duplicateTemplateToLibrary(builtin, []);

      expect(copy?.id).toBe("generic_explicit");
      expect(copy?.name).toBe("Generic Explicit");
      expect(copy?.type).toBe(builtin.type);
      expect(copy?.inputs).toEqual([...builtin.inputs]);

      const written = fs.get(`${DIR}/generic_explicit.json`);
      expect(written).toBeDefined();
      expect(JSON.parse(written!)).toEqual({
        name: "Generic Explicit",
        type: builtin.type,
        inputs: [...builtin.inputs],
        outputs: [...builtin.outputs],
      });
    });

    it("stores no id in the file, since the filename is the id", async () => {
      await duplicateTemplateToLibrary(builtin, []);
      expect(JSON.parse(fs.get(`${DIR}/generic_explicit.json`)!)).not.toHaveProperty("id");
    });

    it("does not carry the builtin_ prefix into the library", async () => {
      const copy = await duplicateTemplateToLibrary(builtin, []);
      expect(copy?.id).not.toContain("builtin_");
      expect([...fs.keys()].join()).not.toContain("builtin_");
    });

    it("gives the copy unfrozen arrays so it stays editable", async () => {
      const copy = await duplicateTemplateToLibrary(builtin, []);
      expect(Object.isFrozen(copy!.inputs)).toBe(false);
      expect(() => copy!.inputs.push("extra")).not.toThrow();
    });

    it("never clobbers an earlier copy when duplicating twice", async () => {
      await duplicateTemplateToLibrary(builtin, []);
      const first = fs.get(`${DIR}/generic_explicit.json`);

      const second = await duplicateTemplateToLibrary(builtin, await loadSavedTemplates());

      expect(second?.id).toBe("generic_explicit_2");
      expect(second?.name).toBe("Generic Explicit (2)");
      expect(JSON.parse(fs.get(`${DIR}/generic_explicit_2.json`)!).name).toBe("Generic Explicit (2)");
      // The user's first copy is byte-identical to before the second duplicate.
      expect(fs.get(`${DIR}/generic_explicit.json`)).toBe(first);
    });

    it("preserves edits made to an earlier copy", async () => {
      const copy = await duplicateTemplateToLibrary(builtin, []);
      copy!.inputs = ["edited"];
      await saveTemplate(copy!);

      await duplicateTemplateToLibrary(builtin, await loadSavedTemplates());

      expect(JSON.parse(fs.get(`${DIR}/generic_explicit.json`)!).inputs).toEqual(["edited"]);
    });

    it("returns null and writes nothing outside Electron", async () => {
      fileStorage = false;
      expect(await duplicateTemplateToLibrary(builtin, [])).toBeNull();
      expect(fs.size).toBe(0);
      expect(dirs.size).toBe(0);
    });

    it.each(BUILTIN_ELEMENT_TEMPLATES.map((t) => [t.name, t] as const))(
      "duplicates the shipped %s type without mutating it",
      async (_name, shipped) => {
        const copy = await duplicateTemplateToLibrary(shipped, []);
        const id = slugTemplateId(shipped.name, []);

        expect(copy?.id).toBe(id);
        expect(copy?.name).toBe(shipped.name);
        expect(JSON.parse(fs.get(`${DIR}/${id}.json`)!)).toEqual({
          name: shipped.name,
          type: shipped.type,
          inputs: [...shipped.inputs],
          outputs: [...shipped.outputs],
          ...metadataFields(shipped),
        });
        expect(templateMetadata((await loadSavedTemplates())[0]!)).toEqual(templateMetadata(shipped));
        // The shipped entry is frozen; duplicating must not have touched it.
        expect(Object.isFrozen(shipped.inputs)).toBe(true);
      },
    );
  });

  describe("loadSavedTemplates", () => {
    it("returns an empty list outside Electron", async () => {
      fileStorage = false;
      expect(await loadSavedTemplates()).toEqual([]);
    });

    it("returns an empty list before the directory exists", async () => {
      expect(await loadSavedTemplates()).toEqual([]);
    });

    it("round-trips duplicates with ids derived from filenames, sorted by name", async () => {
      await duplicateTemplateToLibrary(builtin, []);
      await duplicateTemplateToLibrary(builtin, await loadSavedTemplates());

      const loaded = await loadSavedTemplates();
      expect(loaded.map((t) => [t.id, t.name])).toEqual([
        ["generic_explicit", "Generic Explicit"],
        ["generic_explicit_2", "Generic Explicit (2)"],
      ]);
      expect(loaded[0]).toBeInstanceOf(N2Template);
      expect(loaded[0]!.inputs).toEqual([...builtin.inputs]);
    });
  });

  describe("where a type comes from", () => {
    it("writes authors and license to the entry and reads them back", async () => {
      const created = await createSavedTemplate(
        { name: "Aero", type: "explicit", inputs: [], outputs: [], authors: ["Ada Lovelace", "Alan Turing"], license: "MIT" },
        [],
      );
      const entry = JSON.parse(fs.get(`${DIR}/${created.id}.json`)!);
      expect(entry.authors).toEqual(["Ada Lovelace", "Alan Turing"]);
      expect(entry.license).toBe("MIT");
      expect(templateMetadata((await loadSavedTemplates())[0]!)).toEqual({
        origin: "",
        authors: ["Ada Lovelace", "Alan Turing"],
        license: "MIT",
        versions: [],
        defaultVersion: "",
      });
    });

    it("is written to the entry and read back", async () => {
      const created = await createSavedTemplate(
        { name: "Aero", type: "explicit", inputs: [], outputs: [], origin: " github.com/org/aero " },
        [],
      );
      expect(JSON.parse(fs.get(`${DIR}/${created.id}.json`)!).origin).toBe("github.com/org/aero");
      expect(templateMetadata((await loadSavedTemplates())[0]!).origin).toBe("github.com/org/aero");
    });

    it("is left out of an entry that has none", async () => {
      const created = await createSavedTemplate({ name: "Aero", type: "explicit", inputs: [], outputs: [] }, []);
      const entry = JSON.parse(fs.get(`${DIR}/${created.id}.json`)!);
      expect(["origin", "authors", "license"].filter((k) => k in entry)).toEqual([]);
    });

    it("comes along when a type is duplicated or saved from a diagram", async () => {
      const source = new N2Template("aero", "Aero", "explicit");
      setTemplateMetadata(source, { origin: "github.com/org/aero" });
      await saveTemplate(source);
      await duplicateTemplateToLibrary(source, await loadSavedTemplates());
      const loaded = await loadSavedTemplates();
      expect(loaded.map((t) => templateMetadata(t).origin)).toEqual(["github.com/org/aero", "github.com/org/aero"]);
    });
  });

  describe("deleteSavedTemplate", () => {
    it("removes only the named copy", async () => {
      await duplicateTemplateToLibrary(builtin, []);
      await duplicateTemplateToLibrary(builtin, await loadSavedTemplates());

      await deleteSavedTemplate("generic_explicit_2");

      expect(await loadSavedTemplates()).toHaveLength(1);
      expect(fs.has(`${DIR}/generic_explicit.json`)).toBe(true);
    });

    it("rejects an id that would escape the templates directory", async () => {
      await expect(deleteSavedTemplate("../../escape")).rejects.toThrow();
    });
  });
});

describe("updateSavedTemplate", () => {
  beforeEach(() => {
    fs.clear();
    dirs.clear();
    fileStorage = true;
  });

  it("overwrites the entry the id names", async () => {
    const tmpl = new N2Template("aero", "Aero", "explicit");
    tmpl.inputs = ["alpha"];
    await saveTemplate(tmpl);

    tmpl.inputs = ["alpha", "mach"];
    tmpl.type = "solver";
    await updateSavedTemplate(tmpl);

    expect([...fs.keys()]).toEqual([`${DIR}/aero.json`]);
    const saved = JSON.parse(fs.get(`${DIR}/aero.json`)!);
    expect(saved).toMatchObject({ name: "Aero", type: "solver", inputs: ["alpha", "mach"] });
  });

  it("renames in place instead of forking a second file", async () => {
    const tmpl = new N2Template("aero", "Aero", "explicit");
    await saveTemplate(tmpl);

    tmpl.name = "Aerodynamics";
    await updateSavedTemplate(tmpl);

    // saveTemplate would have written aero_2.json and orphaned the original.
    expect([...fs.keys()]).toEqual([`${DIR}/aero.json`]);
    expect(JSON.parse(fs.get(`${DIR}/aero.json`)!).name).toBe("Aerodynamics");

    const loaded = await loadSavedTemplates();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.name).toBe("Aerodynamics");
    expect(loaded[0]!.id).toBe("aero");
  });

  it("rejects an id that would escape the templates directory", async () => {
    const evil = new N2Template("../../etc/passwd", "Evil", "explicit");
    await expect(updateSavedTemplate(evil)).rejects.toThrow(/may contain only/);
    expect(fs.size).toBe(0);
  });
});

describe("createSavedTemplate", () => {
  beforeEach(() => {
    fs.clear();
    dirs.clear();
    fileStorage = true;
  });

  it("slugs an id from the name and writes the entry", async () => {
    const created = await createSavedTemplate(
      { name: "Aero Solver", type: "solver", inputs: ["a"], outputs: ["b"] },
      [],
    );

    expect(created.id).toBe("aero_solver");
    expect(fs.has(`${DIR}/aero_solver.json`)).toBe(true);
    expect(JSON.parse(fs.get(`${DIR}/aero_solver.json`)!)).toMatchObject({
      name: "Aero Solver",
      type: "solver",
      inputs: ["a"],
      outputs: ["b"],
    });
  });

  it("picks a free id so a new entry cannot overwrite an existing one", async () => {
    const existing = new N2Template("aero_solver", "Something Else", "explicit");
    await saveTemplate(existing);

    const created = await createSavedTemplate(
      { name: "Aero Solver", type: "solver", inputs: [], outputs: [] },
      [existing],
    );

    expect(created.id).toBe("aero_solver_2");
    expect(JSON.parse(fs.get(`${DIR}/aero_solver.json`)!).name).toBe("Something Else");
    expect(await loadSavedTemplates()).toHaveLength(2);
  });

  it("copies the port arrays so later edits do not reach into the caller's", async () => {
    const inputs = ["a"];
    const created = await createSavedTemplate(
      { name: "Copy", type: "explicit", inputs, outputs: [] },
      [],
    );
    inputs.push("b");
    expect(created.inputs).toEqual(["a"]);
  });
});
