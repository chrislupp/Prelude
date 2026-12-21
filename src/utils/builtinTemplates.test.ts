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
import { N2Template } from "mdo-n2";
import {
  BUILTIN_ELEMENT_TEMPLATES,
  BUILTIN_ELEMENT_TYPES,
  BUILTIN_TEMPLATE_ID_PREFIX,
  isBuiltinTemplateId,
  parseBuiltinTemplateFile,
} from "./builtinTemplates";
import { assertSafeFileId } from "./safeFileId";
import { templateMetadata } from "./templateMetadata";

// Same glob the loader uses, so the count below reflects the files on disk.
const files = import.meta.glob<unknown>("../data/templates/*.json", {
  eager: true,
  import: "default",
});

describe("BUILTIN_ELEMENT_TEMPLATES", () => {
  it("ships at least one type", () => {
    expect(BUILTIN_ELEMENT_TEMPLATES.length).toBeGreaterThan(0);
  });

  it("parses every bundled file without silently dropping any", () => {
    expect(BUILTIN_ELEMENT_TEMPLATES.length).toBe(Object.keys(files).length);
  });

  it("exposes N2Template instances so the diagram can consume them", () => {
    for (const tmpl of BUILTIN_ELEMENT_TEMPLATES) {
      expect(tmpl).toBeInstanceOf(N2Template);
    }
  });

  it("gives every entry a prefixed, filename-safe, unique id", () => {
    const ids = BUILTIN_ELEMENT_TEMPLATES.map((t) => t.id);
    for (const id of ids) {
      expect(isBuiltinTemplateId(id)).toBe(true);
      expect(() => assertSafeFileId(id)).not.toThrow();
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every entry a unique non-empty name and a known type", () => {
    const names = BUILTIN_ELEMENT_TEMPLATES.map((t) => t.name);
    for (const tmpl of BUILTIN_ELEMENT_TEMPLATES) {
      expect(tmpl.name.length).toBeGreaterThan(0);
      expect(BUILTIN_ELEMENT_TYPES).toContain(tmpl.type);
      expect(Array.isArray(tmpl.inputs)).toBe(true);
      expect(Array.isArray(tmpl.outputs)).toBe(true);
      expect(tmpl.inputs.every((v) => typeof v === "string")).toBe(true);
      expect(tmpl.outputs.every((v) => typeof v === "string")).toBe(true);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it("is sorted by name", () => {
    const names = BUILTIN_ELEMENT_TEMPLATES.map((t) => t.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("freezes entries so callers cannot mutate the shipped data", () => {
    for (const tmpl of BUILTIN_ELEMENT_TEMPLATES) {
      expect(Object.isFrozen(tmpl)).toBe(true);
      expect(() => (tmpl.inputs as string[]).push("z")).toThrow();
      expect(() => (tmpl.outputs as string[]).push("z")).toThrow();
    }
  });
});

describe("parseBuiltinTemplateFile", () => {
  const valid = { name: "Aero", type: "explicit", inputs: ["a"], outputs: ["b"] };

  it("derives the id from the filename", () => {
    const tmpl = parseBuiltinTemplateFile("../data/templates/foo.json", valid);
    expect(tmpl?.id).toBe(`${BUILTIN_TEMPLATE_ID_PREFIX}foo`);
    expect(tmpl?.name).toBe("Aero");
    expect(tmpl?.type).toBe("explicit");
  });

  it("defaults missing inputs and outputs to empty arrays", () => {
    const tmpl = parseBuiltinTemplateFile("../data/templates/foo.json", { name: "Aero", type: "solver" });
    expect(tmpl?.inputs).toEqual([]);
    expect(tmpl?.outputs).toEqual([]);
  });

  it("ignores unknown keys so extra fields stay additive", () => {
    const tmpl = parseBuiltinTemplateFile("../data/templates/foo.json", { ...valid, description: "hi" });
    expect(tmpl?.name).toBe("Aero");
  });

  it("reads an optional origin, and rejects one that is not a string", () => {
    const path = "../data/templates/foo.json";
    expect(templateMetadata(parseBuiltinTemplateFile(path, { ...valid, origin: "github.com/org/aero" })!).origin).toBe("github.com/org/aero");
    expect(templateMetadata(parseBuiltinTemplateFile(path, valid)!).origin).toBe("");
    expect(parseBuiltinTemplateFile(path, { ...valid, origin: 7 })).toBeNull();
  });

  it("reads optional authors and a license, and rejects them in the wrong shape", () => {
    const path = "../data/templates/foo.json";
    const tmpl = parseBuiltinTemplateFile(path, { ...valid, authors: ["Ada Lovelace"], license: "BSD-3-Clause" })!;
    expect(templateMetadata(tmpl)).toEqual({ origin: "", authors: ["Ada Lovelace"], license: "BSD-3-Clause", versions: [], defaultVersion: "" });
    expect(parseBuiltinTemplateFile(path, { ...valid, authors: "Ada Lovelace" })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, license: 3 })).toBeNull();
  });

  it("reads optional versions and a default, and rejects them in the wrong shape", () => {
    const path = "../data/templates/foo.json";
    const tmpl = parseBuiltinTemplateFile(path, { ...valid, versions: ["7.6", "7.7"], defaultVersion: "7.6" })!;
    expect(templateMetadata(tmpl)).toMatchObject({ versions: ["7.6", "7.7"], defaultVersion: "7.6" });
    expect(parseBuiltinTemplateFile(path, { ...valid, versions: "7.7" })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, defaultVersion: 7 })).toBeNull();
  });

  it("uses the default version and validates each independently stored interface", () => {
    const path = "flow.json";
    const versionDefinitions = {
      "1": { inputs: ["mach"], outputs: ["lift"] },
      "2": { inputs: [], outputs: ["drag"] },
    };
    const entry = { ...valid, versions: ["1", "2"], versionDefinitions };
    const template = parseBuiltinTemplateFile(path, entry)!;
    expect(template.inputs).toEqual([]);
    expect(template.outputs).toEqual(["drag"]);
    expect(templateMetadata(template).versionDefinitions).toEqual(versionDefinitions);
    expect(parseBuiltinTemplateFile(path, { ...entry, versions: ["1", "3"] })).toBeNull();
    versionDefinitions["1"].inputs.push("mach");
    expect(parseBuiltinTemplateFile(path, entry)).toBeNull();
    expect(templateMetadata(template).versionDefinitions!["1"].inputs).toEqual(["mach"]);
  });

  it("expands a shared release into independent interfaces and rejects dangling or cyclic references", () => {
    const versions = ["1", "2"];
    const parse = (versionDefinitions: object) => parseBuiltinTemplateFile("flow.json", { ...valid, versions, versionDefinitions });
    const first = { inputs: ["a"], outputs: ["b"] };
    const t = parse({ "1": first, "2": "1" })!;
    const definitions = templateMetadata(t).versionDefinitions!;
    expect(definitions["2"]).toEqual(first);
    expect(definitions["2"].inputs).not.toBe(definitions["1"].inputs);
    expect(parse({ "1": first, "2": "3" })).toBeNull();
    expect(parse({ "1": "2", "2": "1" })).toBeNull();
  });

  it("skips invalid setup rules without throwing during startup", () => {
    const configuration = { options: [], variables: [], exclusions: [], philote: "unknown" };
    expect(parseBuiltinTemplateFile("bad.json", { ...valid, configuration })).toBeNull();
  });

  it("rejects a filename that is unsafe as an id", () => {
    expect(parseBuiltinTemplateFile("../data/templates/bad name.json", valid)).toBeNull();
    expect(parseBuiltinTemplateFile("../data/templates/dots.in.name.json", valid)).toBeNull();
  });

  it("rejects contents that break the file contract", () => {
    const path = "../data/templates/foo.json";
    expect(parseBuiltinTemplateFile(path, { ...valid, type: "nonsense" })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, type: undefined })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, name: "   " })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, name: undefined })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, inputs: "a" })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, inputs: ["a", ""] })).toBeNull();
    expect(parseBuiltinTemplateFile(path, { ...valid, outputs: [1] })).toBeNull();
    expect(parseBuiltinTemplateFile(path, null)).toBeNull();
    expect(parseBuiltinTemplateFile(path, "nope")).toBeNull();
    expect(parseBuiltinTemplateFile(path, [valid])).toBeNull();
  });
});

describe("isBuiltinTemplateId", () => {
  it("distinguishes shipped ids from user library ids", () => {
    expect(isBuiltinTemplateId("builtin_x")).toBe(true);
    expect(isBuiltinTemplateId("generic_explicit")).toBe(false);
  });
});
