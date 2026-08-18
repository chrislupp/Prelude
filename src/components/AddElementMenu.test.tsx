// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import AddElementMenu from "./AddElementMenu";
import type { ElementTypeChoice } from "../hooks/useTemplateLibrary";

const choice = (
  id: string,
  name: string,
  source: ElementTypeChoice["source"],
  type = "explicit",
): ElementTypeChoice => ({ template: new N2Template(id, name, type), source });

const CHOICES = [
  choice("t1", "My Own Type", "diagram"),
  choice("s1", "Saved Solver", "saved", "solver"),
  choice("builtin_snopt", "SNOPT", "builtin", "driver"),
];

function renderMenu(choices = CHOICES) {
  const onSelectTemplate = vi.fn();
  const onSelectCustom = vi.fn();
  const onClose = vi.fn();
  render(
    <AddElementMenu
      open
      onClose={onClose}
      onSelectCustom={onSelectCustom}
      onSelectTemplate={onSelectTemplate}
      choices={choices}
      anchorX={10}
      anchorY={20}
    />,
  );
  return { onSelectTemplate, onSelectCustom, onClose };
}

const headings = () =>
  screen.queryAllByTestId("menu-group-heading").map((h) => h.textContent);

const rowNames = () =>
  screen.queryAllByTestId("add-from-template").map((b) => within(b).getAllByText(/.+/)[0]!.textContent);

describe("AddElementMenu", () => {
  it("renders nothing when closed", () => {
    render(
      <AddElementMenu
        open={false}
        onClose={vi.fn()}
        onSelectCustom={vi.fn()}
        onSelectTemplate={vi.fn()}
        choices={CHOICES}
        anchorX={0}
        anchorY={0}
      />,
    );
    expect(screen.queryByTestId("add-element-menu")).toBeNull();
  });

  it("offers library types alongside the diagram's own, under their origins", () => {
    renderMenu();

    expect(headings()).toEqual(["In this diagram", "Library"]);
    expect(rowNames()).toEqual(["My Own Type", "Saved Solver", "SNOPT"]);
    expect(screen.getByTestId("add-custom-element")).toBeInTheDocument();
  });

  it("heads the only group when the diagram has no types of its own", () => {
    renderMenu([CHOICES[1]!, CHOICES[2]!]);
    expect(headings()).toEqual(["Library"]);
  });

  it("hands back the type that was picked, library or not", async () => {
    const { onSelectTemplate } = renderMenu();

    await userEvent.click(screen.getAllByTestId("add-from-template")[2]!);

    expect(onSelectTemplate).toHaveBeenCalledWith(CHOICES[2]!.template);
  });

  it("shows each type's element type", () => {
    renderMenu();
    const rows = screen.getAllByTestId("add-from-template");
    expect(within(rows[2]!).getByText("Driver")).toBeInTheDocument();
  });

  it("searches across both groups by name and by element type", async () => {
    renderMenu();

    await userEvent.type(screen.getByTestId("template-search"), "snop");
    expect(rowNames()).toEqual(["SNOPT"]);
    // Custom Element steps aside once the user is searching for a type.
    expect(screen.queryByTestId("add-custom-element")).toBeNull();

    await userEvent.clear(screen.getByTestId("template-search"));
    await userEvent.type(screen.getByTestId("template-search"), "solver");
    expect(rowNames()).toEqual(["Saved Solver"]);
  });

  it("says so when nothing matches", async () => {
    renderMenu();
    await userEvent.type(screen.getByTestId("template-search"), "zzz");

    expect(screen.getByText("No matches")).toBeInTheDocument();
    expect(rowNames()).toEqual([]);
  });

  it("drops the search box when there are no types at all", () => {
    renderMenu([]);
    expect(screen.queryByTestId("template-search")).toBeNull();
    expect(screen.getByTestId("add-custom-element")).toBeInTheDocument();
  });

  // Keys are handled on the menu container; the search field has focus, so
  // typing there is what a user actually does.
  it("walks the list with the arrow keys and picks with Enter", async () => {
    const { onSelectTemplate, onSelectCustom } = renderMenu();
    const search = screen.getByTestId("template-search");

    // Index 0 is Custom Element; the three types follow.
    await userEvent.type(search, "{ArrowDown}{ArrowDown}{Enter}");
    expect(onSelectTemplate).toHaveBeenCalledWith(CHOICES[1]!.template);

    await userEvent.type(search, "{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{Enter}");
    expect(onSelectCustom).toHaveBeenCalled();
  });

  it("closes on Escape", async () => {
    const { onClose } = renderMenu();
    await userEvent.type(screen.getByTestId("template-search"), "{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
