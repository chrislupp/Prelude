// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, expect, it } from "vitest";
import { N2Element } from "mdo-n2";
import { dropSlot, relocate } from "./elementMove";

function diagram() {
  const a = new N2Element("A", "a", "explicit");
  const b = new N2Element("B", "b", "explicit");
  const group = new N2Element("Group", "g", "group");
  const partition = new N2Element("Partition", "p", "partition");
  Object.assign(a, { x: 0, y: 0, width: 60, height: 60 });
  Object.assign(group, { x: 80, y: 80, width: 160, height: 160 });
  Object.assign(partition, { x: 100, y: 100, width: 120, height: 120 });
  Object.assign(b, { x: 130, y: 130, width: 60, height: 60 });
  partition.children.push(b);
  group.children.push(partition);
  return { roots: [a, group], a, b, group, partition };
}

describe("diagonal drop targets", () => {
  it("distinguishes gaps inside a partition, in its parent, and outside both", () => {
    const { roots, a, b } = diagram();
    expect(dropSlot(roots, a, 135, 135, 1)).toEqual({ parentId: "p", index: 0 });
    expect(dropSlot(roots, a, 180, 180, 1)).toEqual({ parentId: "p", index: 1 });
    expect(dropSlot(roots, b, 100, 100, 1)).toEqual({ parentId: "g", index: 0 });
    expect(dropSlot(roots, b, 220, 220, 1)).toEqual({ parentId: "g", index: 1 });
    expect(dropSlot(roots, b, 80, 80, 1)).toEqual({ parentId: null, index: 1 });
    expect(dropSlot(roots, b, 240, 240, 1)).toEqual({ parentId: null, index: 2 });
  });

  it("accepts empty containers and treats collapsed ones as a single cell", () => {
    const { roots, a, partition } = diagram();
    partition.children = [];
    expect(dropSlot(roots, a, 160, 160, 1)).toEqual({ parentId: "p", index: 0 });
    partition.collapsed = true;
    expect(dropSlot(roots, a, 160, 160, 1)).toEqual({ parentId: "g", index: 1 });
  });

  it("rejects the original position, a container's own contents and distant canvas", () => {
    const { roots, a, group } = diagram();
    expect(dropSlot(roots, a, 20, 25, 1)).toBeNull();
    expect(dropSlot(roots, group, 160, 160, 1)).toBeNull();
    expect(dropSlot(roots, a, 250, 250, 1)).toEqual({ parentId: null, index: 1 });
    expect(dropSlot(roots, a, 250, 250, 2)).toBeNull();
  });
});

describe("relocate", () => {
  it("uses the index after removal and keeps the moved subtree intact", () => {
    const { roots, a, group, partition, b } = diagram();
    expect(relocate(roots, "a", null, 1)).toBe(true);
    expect(roots).toEqual([group, a]);
    expect(relocate(roots, "p", null, 1)).toBe(true);
    expect(roots).toEqual([group, partition, a]);
    expect(group.children).toEqual([]);
    expect(partition.children[0]).toBe(b);
  });

  it("leaves the tree untouched for cycles, non-containers, stale ids or invalid gaps", () => {
    const { roots, a, b, group, partition } = diagram();
    expect(relocate(roots, "g", "p")).toBe(false);
    expect(relocate(roots, "p", "p")).toBe(false);
    expect(relocate(roots, "a", "b")).toBe(false);
    expect(relocate(roots, "a", "missing")).toBe(false);
    expect(relocate(roots, "missing", "g")).toBe(false);
    expect(relocate(roots, "b", "g", -1)).toBe(false);
    expect(relocate(roots, "a", null, 2)).toBe(false);
    expect(relocate(roots, "b", "p")).toBe(false);
    expect(roots).toEqual([a, group]);
    expect(group.children).toEqual([partition]);
    expect(partition.children).toEqual([b]);
  });
});
