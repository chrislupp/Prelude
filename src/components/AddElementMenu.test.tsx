// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import AddElementMenu from "./AddElementMenu";
import { resetPointerKind } from "../hooks/usePointerKind";
import type { ElementTypeChoice } from "../hooks/useTemplateLibrary";
import type { SavedGroup } from "../utils/savedGroups";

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

const savedGroup = (id: string, name: string, description = ""): SavedGroup => ({
  id,
  name,
  description,
  elementCount: 3,
  json: {
    prelude: { kind: "group", version: 1 },
    disciplines: [{ id, name, type: "group", disciplines: [] }],
  },
  content: "{}",
});

const GROUPS = [savedGroup("loop", "Aerostructural Loop", "aero + struct")];

function renderMenu(choices = CHOICES, groups: SavedGroup[] = []) {
  const onSelectTemplate = vi.fn();
  const onSelectCustom = vi.fn();
  const onSelectGroup = vi.fn();
  const onClose = vi.fn();
  render(
    <AddElementMenu
      open
      onClose={onClose}
      onSelectCustom={onSelectCustom}
      onSelectTemplate={onSelectTemplate}
      onSelectGroup={onSelectGroup}
      choices={choices}
      groups={groups}
      anchorX={10}
      anchorY={20}
    />,
  );
  return { onSelectTemplate, onSelectCustom, onSelectGroup, onClose };
}

const headings = () =>
  screen.queryAllByTestId("menu-group-heading").map((h) => h.textContent);

const rowNames = () =>
  screen.queryAllByTestId("add-from-template").map((b) => within(b).getAllByText(/.+/)[0]!.textContent);

describe("AddElementMenu", () => {
  afterEach(() => resetPointerKind());

  it("focuses the search for a keyboard and mouse", async () => {
    renderMenu();
    await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
  });

  // Focus raises the on-screen keyboard, which on a phone covers the list
  it("leaves the search unfocused when opened by a tap", async () => {
    const props = {
      onClose: vi.fn(),
      onSelectCustom: vi.fn(),
      onSelectTemplate: vi.fn(),
      onSelectGroup: vi.fn(),
      choices: CHOICES,
      groups: [],
      anchorX: 10,
      anchorY: 20,
    };
    const { rerender } = render(<AddElementMenu open={false} {...props} />);
    fireEvent.pointerDown(window, { pointerType: "touch" });
    rerender(<AddElementMenu open {...props} />);
    await new Promise((r) => requestAnimationFrame(r));
    expect(screen.getByTestId("template-search")).not.toHaveFocus();
  });

  it("renders nothing when closed", () => {
    render(
      <AddElementMenu
        open={false}
        onClose={vi.fn()}
        onSelectCustom={vi.fn()}
        onSelectTemplate={vi.fn()}
        onSelectGroup={vi.fn()}
        choices={CHOICES}
        groups={[]}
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
    renderMenu([], []);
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

  describe("saved groups", () => {
    const groupRows = () => screen.queryAllByTestId("add-from-group").map((b) => b.textContent);

    it("offers them under their own heading, after the types", () => {
      renderMenu(CHOICES, GROUPS);

      // Above the shipped catalog, which is long enough to bury them.
      expect(headings()).toEqual(["In this diagram", "Groups", "Library"]);
      expect(groupRows()[0]).toContain("Aerostructural Loop");
    });

    it("says how many elements a group brings with it", () => {
      renderMenu(CHOICES, GROUPS);

      expect(groupRows()[0]).toContain("3");
    });

    it("hands back the group that was picked", async () => {
      const { onSelectGroup } = renderMenu(CHOICES, GROUPS);

      await userEvent.click(screen.getByTestId("add-from-group"));

      expect(onSelectGroup).toHaveBeenCalledWith(GROUPS[0]);
    });

    it("searches groups by name and description alongside the types", async () => {
      renderMenu(CHOICES, GROUPS);
      const search = screen.getByTestId("template-search");

      await userEvent.type(search, "aero");
      expect(groupRows()).toHaveLength(1);
      expect(rowNames()).toEqual([]);

      await userEvent.clear(search);
      await userEvent.type(search, "struct");
      expect(groupRows()).toHaveLength(1);
    });

    it("reaches them with the arrow keys, in the order they are shown", async () => {
      const { onSelectGroup } = renderMenu(CHOICES, GROUPS);

      // Custom Element, the diagram's one type, then the group.
      await userEvent.type(screen.getByTestId("template-search"), "{ArrowDown}{ArrowDown}{Enter}");

      expect(onSelectGroup).toHaveBeenCalledWith(GROUPS[0]);
    });

    it("keeps the search box when the library holds only groups", () => {
      renderMenu([], GROUPS);

      expect(screen.getByTestId("template-search")).toBeInTheDocument();
    });

    it("says nothing matched only when neither a type nor a group did", async () => {
      renderMenu(CHOICES, GROUPS);

      await userEvent.type(screen.getByTestId("template-search"), "aero");
      expect(screen.queryByText("No matches")).toBeNull();

      await userEvent.type(screen.getByTestId("template-search"), "zzz");
      expect(screen.getByText("No matches")).toBeInTheDocument();
    });
  });
});
