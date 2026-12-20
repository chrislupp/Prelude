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

import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import TypeTable from "./TypeTable";
import type { TypeRow } from "./TypeTable";
import { countKinds } from "./KindFilter";

const type = (id: string, name: string, kind: string, inputs: string[] = [], outputs: string[] = []) => {
  const t = new N2Template(id, name, kind);
  t.inputs = inputs;
  t.outputs = outputs;
  return t;
};

const ROWS: TypeRow[] = [
  { key: "a", template: type("a", "SNOPT", "driver"), locked: "Read-only" },
  { key: "b", template: type("b", "Aero", "explicit", ["alpha", "mach"], ["CL"]) },
  { key: "c", template: type("c", "Legacy", "surrogate") },
  { key: "d", template: type("d", "Trim", "implicit", ["CL"], ["alpha"]) },
];

function renderTable(props: Partial<React.ComponentProps<typeof TypeTable>> = {}) {
  const onOpen = vi.fn();
  render(
    <TypeTable
      rows={ROWS}
      selectedKey={null}
      onOpen={onOpen}
      openLabel={(row) => `Edit ${row.template.name}`}
      grouped={false}
      {...props}
    />,
  );
  return { onOpen };
}

const names = () => screen.getAllByTestId("type-row-name").map((n) => n.textContent);

describe("TypeTable", () => {
  it("is a table to assistive technology, one row per type under a header row", () => {
    renderTable();
    expect(screen.getByRole("table", { name: "Element types" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(ROWS.length + 1);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Name",
      "Kind",
      "Inputs",
      "Outputs",
      "Editable",
    ]);
  });

  it("keeps the order it is given when not grouped", () => {
    renderTable();
    expect(names()).toEqual(["SNOPT", "Aero", "Legacy", "Trim"]);
  });

  it("writes the ports out by name and a dash where there are none", () => {
    renderTable();
    const [snopt, aero] = screen.getAllByTestId("type-row");
    expect(within(aero!).getByTestId("type-row-inputs")).toHaveTextContent("alpha, mach");
    expect(within(snopt!).getByTestId("type-row-inputs")).toHaveTextContent("—");
    expect(within(snopt!).getByTestId("type-row-inputs")).not.toHaveAttribute("title");
  });

  it("marks only the rows that cannot be edited", () => {
    renderTable();
    const locks = screen.getAllByTestId("type-row-lock");
    expect(locks).toHaveLength(1);
    expect(locks[0]).toHaveTextContent("Read-only");
  });

  it("opens the row its name is clicked in, and says which one is open", async () => {
    const { onOpen } = renderTable({ selectedKey: "b" });

    await userEvent.click(screen.getByRole("button", { name: "Edit Trim" }));
    expect(onOpen).toHaveBeenCalledWith(ROWS[3]);

    expect(screen.getByRole("button", { name: "Edit Aero" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Edit Trim" })).toHaveAttribute("aria-pressed", "false");
  });

  describe("grouped by kind", () => {
    it("orders the groups as the vocabulary does and puts a kind it does not know last", () => {
      renderTable({ grouped: true });
      expect(names()).toEqual(["Aero", "Trim", "SNOPT", "Legacy"]);
      expect(screen.getByTestId("type-group-surrogate")).toHaveTextContent("surrogate1");
    });

    it("drops the Kind column, since the heading says it", () => {
      renderTable({ grouped: true });
      expect(screen.queryByTestId("type-row-kind")).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Kind" })).toBeNull();
    });
  });

  it("shows use counts in place of the lock where a diagram is behind the rows", () => {
    renderTable({
      showUsed: true,
      rows: [
        { key: "a", template: type("a", "Aero", "explicit"), used: 3 },
        { key: "b", template: type("b", "Spare", "explicit"), used: 0 },
      ],
    });
    expect(screen.getAllByTestId("type-row-used").map((c) => c.getAttribute("title"))).toEqual([
      "Used by 3 elements",
      "Not used by any element",
    ]);
    expect(screen.queryByTestId("type-row-lock")).toBeNull();
  });
});

describe("countKinds", () => {
  it("counts every type under All and a known kind under its own tab", () => {
    const counts = countKinds(ROWS.map((r) => r.template));
    // The unknown kind is in the total and in no tab of its own.
    expect(counts).toEqual({ all: 4, explicit: 1, implicit: 1, solver: 0, driver: 1, datablock: 0 });
  });
});
