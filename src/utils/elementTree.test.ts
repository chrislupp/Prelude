// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { N2Element } from "mdo-n2";
import { ancestorIds } from "./elementTree";

describe("ancestorIds", () => {
  const leaf = new N2Element("Leaf", "leaf", "explicit");
  const inner = new N2Element("Inner", "inner", "group");
  inner.children.push(leaf);
  const outer = new N2Element("Outer", "outer", "partition");
  outer.children.push(inner);
  const top = new N2Element("Top", "top", "explicit");
  const roots = [outer, top];

  it("lists the enclosing containers, nearest first", () => {
    expect(ancestorIds(roots, "leaf")).toEqual(["inner", "outer"]);
  });

  it("is empty at the top level and for an id the tree doesn't hold", () => {
    expect(ancestorIds(roots, "top")).toEqual([]);
    expect(ancestorIds(roots, "missing")).toEqual([]);
  });
});
