// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { N2Element, N2Template } from "mdo-n2";
import { elementVersion, pruneElementVersion, resolveElementVersion, setElementVersion } from "./elementVersion";
import { setTemplateMetadata } from "./templateMetadata";

function snopt(versions: string[] = ["7.6", "7.7"], defaultVersion = ""): N2Template {
  const t = new N2Template("snopt", "SNOPT", "driver");
  setTemplateMetadata(t, { versions, defaultVersion });
  return t;
}

const element = () => {
  const el = new N2Element("SNOPT", "opt", "driver");
  el.templateId = "snopt";
  return el;
};

describe("resolveElementVersion", () => {
  it("is the element's own choice when it made one", () => {
    const el = element();
    setElementVersion(el, "7.6", snopt());
    expect(resolveElementVersion(el, snopt())).toEqual({ version: "7.6", source: "chosen" });
  });

  it("is the type's default when the element chose none", () => {
    expect(resolveElementVersion(element(), snopt(["7.6", "7.7"], "7.6"))).toEqual({ version: "7.6", source: "default" });
  });

  it("is the type's latest when it has no default", () => {
    expect(resolveElementVersion(element(), snopt())).toEqual({ version: "7.7", source: "latest" });
  });

  it("is unspecified when the type lists no versions, or there is no type", () => {
    expect(resolveElementVersion(element(), snopt([]))).toEqual({ version: "", source: "unspecified" });
    expect(resolveElementVersion(element(), undefined)).toEqual({ version: "", source: "unspecified" });
  });

  it("falls back to the default once the type stops listing the chosen version", () => {
    const el = element();
    setElementVersion(el, "7.6", snopt());
    expect(resolveElementVersion(el, snopt(["7.7", "8.0"], "8.0"))).toEqual({ version: "8.0", source: "default" });
  });
});

describe("setElementVersion", () => {
  it("records only a version the type lists, and clears on blank", () => {
    const el = element();
    setElementVersion(el, "9.9", snopt());
    expect(elementVersion(el)).toBe("");
    setElementVersion(el, " 7.6 ", snopt());
    expect(elementVersion(el)).toBe("7.6");
    setElementVersion(el, "", snopt());
    expect(elementVersion(el)).toBe("");
    expect("version" in el).toBe(false);
  });

  it("is pruned when the type no longer lists it, or the element has no type", () => {
    const el = element();
    setElementVersion(el, "7.6", snopt());
    pruneElementVersion(el, snopt(["7.6"]));
    expect(elementVersion(el)).toBe("7.6");
    pruneElementVersion(el, snopt(["7.7"]));
    expect(elementVersion(el)).toBe("");

    setElementVersion(el, "7.6", snopt());
    pruneElementVersion(el, undefined);
    expect(elementVersion(el)).toBe("");
  });
});
