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
