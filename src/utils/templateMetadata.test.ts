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
  applyTemplateMetadata,
  copyTemplate,
  defaultVersionOf,
  isWellFormedMetadata,
  serializeTemplate,
  setTemplateMetadata,
  templateMetadata,
} from "./templateMetadata";

function aero(): N2Template {
  const t = new N2Template("aero", "Aero", "explicit");
  t.inputs = ["x"];
  t.outputs = ["L"];
  return t;
}

const FULL = { origin: "github.com/org/aero", authors: ["Ada Lovelace", "Alan Turing"], license: "Apache-2.0", versions: [], defaultVersion: "" };

describe("templateMetadata", () => {
  it("is empty for a type that records none", () => {
    expect(templateMetadata(aero())).toEqual({ origin: "", authors: [], license: "", versions: [], defaultVersion: "" });
  });

  it("trims what it records, and removes a blank field", () => {
    const t = aero();
    setTemplateMetadata(t, { origin: "  github.com/org/aero ", authors: [" Ada Lovelace ", "", "Ada Lovelace", "Alan Turing"], license: " MIT " });
    expect(templateMetadata(t)).toEqual({ origin: "github.com/org/aero", authors: ["Ada Lovelace", "Alan Turing"], license: "MIT", versions: [], defaultVersion: "" });

    setTemplateMetadata(t, { origin: "   ", authors: [], license: "" });
    expect(templateMetadata(t)).toEqual({ origin: "", authors: [], license: "", versions: [], defaultVersion: "" });
    expect(["origin", "authors", "license"].some((k) => k in t)).toBe(false);
  });

  it("keeps a field the patch leaves out", () => {
    const t = aero();
    setTemplateMetadata(t, FULL);
    setTemplateMetadata(t, { license: "MIT" });
    expect(templateMetadata(t)).toEqual({ ...FULL, license: "MIT", versions: [], defaultVersion: "" });
  });

  it("ignores values of the wrong type", () => {
    const t = aero();
    setTemplateMetadata(t, { origin: 42, authors: "Ada", license: {} });
    expect(templateMetadata(t)).toEqual({ origin: "", authors: [], license: "", versions: [], defaultVersion: "" });
    setTemplateMetadata(t, { authors: ["Ada", 7, null] });
    expect(templateMetadata(t).authors).toEqual(["Ada"]);
  });

  it("hands out a copy of the authors, not the type's own list", () => {
    const t = aero();
    setTemplateMetadata(t, FULL);
    templateMetadata(t).authors.push("Someone Else");
    expect(templateMetadata(t).authors).toEqual(FULL.authors);
  });

  it("is carried by a copy, which owns its own arrays", () => {
    const source = aero();
    setTemplateMetadata(source, FULL);
    Object.freeze(source.inputs);

    const copy = copyTemplate(source, "aero_2", "Aero (2)");

    expect([copy.id, copy.name, copy.type]).toEqual(["aero_2", "Aero (2)", "explicit"]);
    expect(templateMetadata(copy)).toEqual(FULL);
    copy.inputs.push("y");
    expect(source.inputs).toEqual(["x"]);
  });

  it("is written to a file only where it says something, and read back by id", () => {
    const t = aero();
    expect(serializeTemplate(t)).toEqual({ id: "aero", name: "Aero", type: "explicit", inputs: ["x"], outputs: ["L"] });

    setTemplateMetadata(t, { authors: ["Ada Lovelace"] });
    expect(serializeTemplate(t)).toEqual({ id: "aero", name: "Aero", type: "explicit", inputs: ["x"], outputs: ["L"], authors: ["Ada Lovelace"] });

    setTemplateMetadata(t, FULL);
    const written = serializeTemplate(t);
    const loaded = new N2Template("aero", "Aero", "explicit");
    const other = new N2Template("other", "Other", "explicit");
    applyTemplateMetadata([loaded, other], [written, { id: "missing", origin: "x" }, null]);
    expect(templateMetadata(loaded)).toEqual(FULL);
    expect(templateMetadata(other)).toEqual({ origin: "", authors: [], license: "", versions: [], defaultVersion: "" });
  });

  describe("versions", () => {
    it("keeps them in the order given, each once", () => {
      const t = aero();
      setTemplateMetadata(t, { versions: [" 1.0 ", "1.1", "", "1.0", "2.0"] });
      expect(templateMetadata(t).versions).toEqual(["1.0", "1.1", "2.0"]);
    });

    it("keeps a default only when it is one of the versions", () => {
      const t = aero();
      setTemplateMetadata(t, { defaultVersion: "1.0" });
      expect(templateMetadata(t).defaultVersion).toBe("");

      setTemplateMetadata(t, { versions: ["1.0", "2.0"], defaultVersion: "1.0" });
      expect(templateMetadata(t).defaultVersion).toBe("1.0");
      setTemplateMetadata(t, { defaultVersion: "3.0" });
      expect(templateMetadata(t).defaultVersion).toBe("");
    });

    it("drops the default when its version is removed", () => {
      const t = aero();
      setTemplateMetadata(t, { versions: ["1.0", "2.0"], defaultVersion: "1.0" });
      setTemplateMetadata(t, { versions: ["2.0", "3.0"] });
      expect(templateMetadata(t).defaultVersion).toBe("");
    });

    it("uses the default, else the latest, else none", () => {
      const t = aero();
      expect(defaultVersionOf(t)).toBe("");
      setTemplateMetadata(t, { versions: ["1.0", "2.0"] });
      expect(defaultVersionOf(t)).toBe("2.0");
      setTemplateMetadata(t, { defaultVersion: "1.0" });
      expect(defaultVersionOf(t)).toBe("1.0");
    });

    it("are written to a file and read back", () => {
      const t = aero();
      setTemplateMetadata(t, { versions: ["1.0", "2.0"], defaultVersion: "1.0" });
      const written = serializeTemplate(t);
      expect(written).toMatchObject({ versions: ["1.0", "2.0"], defaultVersion: "1.0" });
      const loaded = new N2Template("aero", "Aero", "explicit");
      applyTemplateMetadata([loaded], [written]);
      expect(templateMetadata(loaded)).toMatchObject({ versions: ["1.0", "2.0"], defaultVersion: "1.0" });
    });
  });

  it("calls a shipped entry well-formed only when each field is absent or of its type", () => {
    expect(isWellFormedMetadata({})).toBe(true);
    expect(isWellFormedMetadata({ ...FULL })).toBe(true);
    expect(isWellFormedMetadata({ origin: 1 })).toBe(false);
    expect(isWellFormedMetadata({ license: ["MIT"] })).toBe(false);
    expect(isWellFormedMetadata({ authors: "Ada" })).toBe(false);
    expect(isWellFormedMetadata({ authors: ["Ada", 2] })).toBe(false);
    expect(isWellFormedMetadata({ versions: ["1.0"], defaultVersion: "1.0" })).toBe(true);
    expect(isWellFormedMetadata({ versions: "1.0" })).toBe(false);
    expect(isWellFormedMetadata({ defaultVersion: 1 })).toBe(false);
  });
});
