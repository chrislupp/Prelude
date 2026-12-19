// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import AddElementMenu from "./AddElementMenu";
import { setTemplateMetadata } from "../utils/templateMetadata";
import { resetInputKind } from "../utils/inputKind";
import { clearStripInsets, setStripInsets } from "../utils/uncovered";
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
  it("keeps the first choice when the menu opens under a stationary pointer", async () => {
    const { onSelectCustom } = renderMenu();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveFocus());
    fireEvent.mouseEnter(screen.getByText("SNOPT"));
    await userEvent.keyboard("{Enter}");
    expect(onSelectCustom).toHaveBeenCalledOnce();
  });

  it("finds Custom Element and announces the active result", async () => {
    const { onSelectCustom } = renderMenu();
    await userEvent.type(screen.getByTestId("template-search"), "custom");
    expect(screen.queryByText("No matches")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Custom Element, 1 of 1");
    await userEvent.keyboard("{Enter}");
    expect(onSelectCustom).toHaveBeenCalledOnce();
  });

  it("activates the focused button even when the arrow highlight was elsewhere", async () => {
    const { onSelectTemplate, onSelectCustom } = renderMenu();
    screen.getByTestId("template-search").focus();
    await userEvent.keyboard("{ArrowDown}{Tab}{Enter}");
    expect(onSelectCustom).toHaveBeenCalledOnce();
    expect(onSelectTemplate).not.toHaveBeenCalled();
    await userEvent.keyboard("{Tab}{Enter}");
    expect(onSelectTemplate).toHaveBeenCalledExactlyOnceWith(CHOICES[0].template);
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

  describe("versions", () => {
    const versioned = () => {
      const c = choice("t1", "Aero", "diagram");
      setTemplateMetadata(c.template, { versions: ["1.0", "2.0", "3.0"], defaultVersion: "2.0" });
      return [c, choice("t2", "Plain", "diagram")];
    };

    it("places a type at its default version in one click", async () => {
      const choices = versioned();
      const { onSelectTemplate } = renderMenu(choices);
      await userEvent.click(screen.getAllByTestId("add-from-template")[0]!);
      expect(onSelectTemplate).toHaveBeenCalledWith(choices[0]!.template);
      expect(onSelectTemplate.mock.calls[0]).toHaveLength(1);
    });

    it("lists a type's versions on request and places the one picked", async () => {
      const choices = versioned();
      const { onSelectTemplate } = renderMenu(choices);
      // Only a type that has versions offers them.
      expect(screen.getAllByTestId("template-versions-toggle")).toHaveLength(1);
      expect(screen.queryByTestId("add-from-template-version")).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Versions of Aero" }));
      const rows = screen.getAllByTestId("add-from-template-version");
      expect(rows.map((r) => r.textContent)).toEqual(["1.0", "2.0default", "3.0"]);

      await userEvent.click(rows[0]!);
      expect(onSelectTemplate).toHaveBeenCalledWith(choices[0]!.template, "1.0");
    });

    it("opens the versions with the right arrow and closes them with the left", async () => {
      const choices = versioned();
      const { onSelectTemplate } = renderMenu(choices);
      const search = screen.getByTestId("template-search");

      await userEvent.type(search, "{ArrowDown}{ArrowRight}");
      expect(screen.getAllByTestId("add-from-template-version")).toHaveLength(3);
      await userEvent.type(search, "{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
      expect(onSelectTemplate).toHaveBeenLastCalledWith(choices[0]!.template, "3.0");

      await userEvent.type(search, "{ArrowLeft}");
      expect(screen.queryByTestId("add-from-template-version")).toBeNull();
      await userEvent.type(search, "{Enter}");
      expect(onSelectTemplate).toHaveBeenLastCalledWith(choices[0]!.template);
    });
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

describe("AddElementMenu on a touch host", () => {
  // Focusing the search raises the on-screen keyboard over a list that is
  // usually short enough to tap.
  it("leaves the search field alone under a finger, and still takes the keys", async () => {
    resetInputKind("touch");
    renderMenu();
    await waitFor(() => expect(screen.getByTestId("add-element-menu")).toHaveFocus());
    expect(screen.getByTestId("template-search")).not.toHaveFocus();
  });

  it("focuses the search for a pointer, as it always has", async () => {
    renderMenu();
    await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
  });
});

describe("AddElementMenu placement", () => {
  it("keeps the search field in place as the list shrinks", () => {
    let resize = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() {}
    });
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
    try {
      render(<AddElementMenu open choices={CHOICES} groups={[]} anchorX={320} anchorY={450}
        onClose={vi.fn()} onSelectCustom={vi.fn()} onSelectTemplate={vi.fn()} onSelectGroup={vi.fn()} />);
      const menu = screen.getByTestId("add-element-menu");
      expect(menu.style.top).toBe("50px");
      height.mockReturnValue(80);
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "SNOPT" } });
      act(resize);
      expect(menu.style.top).toBe("50px");
    } finally {
      vi.unstubAllGlobals();
      height.mockRestore();
    }
  });

  // The "+" used most is the one at the end of the diagonal: the corner of
  // the window, where a menu opened at the point was mostly outside it.
  it("flips back onto the screen when asked for near the far corner", () => {
    Object.defineProperty(window, "innerWidth", { value: 834, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 1210, configurable: true });
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(224);
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
    render(
      <AddElementMenu
        open
        onClose={vi.fn()}
        onSelectCustom={vi.fn()}
        onSelectTemplate={vi.fn()}
        onSelectGroup={vi.fn()}
        choices={CHOICES}
        groups={[]}
        anchorX={790}
        anchorY={1100}
      />,
    );
    const menu = screen.getByTestId("add-element-menu");
    expect(menu.style.left).toBe("566px");
    expect(menu.style.top).toBe("700px");
    width.mockRestore();
    height.mockRestore();
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
  });

  // The toolbar's strip on an iPhone Duo covers one edge: the menu flips and
  // is held clear of it, as it is of the window's own edge.
  it("keeps clear of a toolbar strip along the right edge", () => {
    Object.defineProperty(window, "innerWidth", { value: 874, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 402, configurable: true });
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(224);
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(240);
    setStripInsets(0, 74);
    const props = { onClose: vi.fn(), onSelectCustom: vi.fn(), onSelectTemplate: vi.fn(), onSelectGroup: vi.fn(), choices: CHOICES, groups: [] };
    const { unmount } = render(<AddElementMenu open {...props} anchorX={620} anchorY={40} />);
    // 800 is where the strip starts: 620 + 224 would run under it, so it flips
    expect(screen.getByTestId("add-element-menu").style.left).toBe("396px");
    unmount();

    clearStripInsets();
    render(<AddElementMenu open {...props} anchorX={620} anchorY={40} />);
    // With no strip the same menu has the whole window, and opens where asked
    expect(screen.getByTestId("add-element-menu").style.left).toBe("620px");
    width.mockRestore();
    height.mockRestore();
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
  });
});
