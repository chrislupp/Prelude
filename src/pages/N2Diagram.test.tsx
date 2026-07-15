import { describe, it, expect } from "vitest";
import { useLayoutEffect } from "react";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { N2Data, N2Element } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { ThemeProvider } from "../context/ThemeContext";
import N2Diagram from "./N2Diagram";

function renderDiagram() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <DiagramProvider>
          <N2Diagram />
        </DiagramProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

function LoadDiagram({ data }: { data: N2Data }) {
  const { setN2Data } = useDiagram();
  useLayoutEffect(() => setN2Data(data), [data, setN2Data]);
  return null;
}

function renderDiagramWithData(data: N2Data) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <DiagramProvider>
          <LoadDiagram data={data} />
          <N2Diagram />
        </DiagramProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("N2Diagram", () => {
  it("renders an SVG element", () => {
    const { container } = renderDiagram();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("SVG contains a background rect", () => {
    const { container } = renderDiagram();
    const rect = container.querySelector("svg > rect");
    expect(rect).toBeInTheDocument();
  });

  it("SVG contains a <g id='n2'> transform group", () => {
    const { container } = renderDiagram();
    const group = container.querySelector("svg > g#n2");
    expect(group).toBeInTheDocument();
  });

  it("'+' button appears in select mode", async () => {
    const { container } = renderDiagram();
    // Switch to select mode
    await act(async () => {
      await userEvent.keyboard("a");
    });
    const addBtn = container.querySelector(".add-element-btn");
    expect(addBtn).toBeInTheDocument();
  });

  it("'+' button does not appear in pan mode", () => {
    const { container } = renderDiagram();
    // Default mode is pan
    const addBtn = container.querySelector(".add-element-btn");
    expect(addBtn).not.toBeInTheDocument();
  });

  it("clicking '+' button opens the add element menu", async () => {
    const { container } = renderDiagram();
    // Switch to select mode
    await act(async () => {
      await userEvent.keyboard("a");
    });
    const addBtn = container.querySelector(".add-element-btn") as SVGGElement;
    expect(addBtn).toBeInTheDocument();

    // Click the button
    await act(async () => {
      addBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 100, clientY: 100 }));
    });

    expect(screen.getByTestId("add-element-menu")).toBeInTheDocument();
    expect(screen.getByText("Custom Element")).toBeInTheDocument();
  });

  it("keeps nodes above existing process paths so they can start another process", async () => {
    const data = new N2Data();
    data.disciplines.push(
      new N2Element("A", "a", "explicit"),
      new N2Element("B", "b", "explicit"),
    );
    data.addProcess(["a", "b"], true);

    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("x");
    });

    const processHitArea = container.querySelector(".process-hit-area");
    const nodeTargets = container.querySelectorAll(".process-step-target");
    expect(processHitArea).toBeInTheDocument();
    expect(nodeTargets).toHaveLength(2);

    // Later SVG siblings receive pointer events first where shapes overlap.
    expect(processHitArea!.compareDocumentPosition(nodeTargets[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await act(async () => {
      nodeTargets[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(screen.getByTestId("draft-step-0")).toHaveTextContent("A");
    expect(screen.queryByTestId("process-modal-backdrop")).not.toBeInTheDocument();
  });
});

describe("collapse/expand", () => {
  function makeGrouped() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    data.disciplines.push(grp, new N2Element("C", "c", "explicit"));
    return data;
  }

  it("shows a collapse toggle only for containers in pan (view) mode", () => {
    // Pan is the default mode — the toggle is a view control, not an edit one
    const { container } = renderDiagramWithData(makeGrouped());
    expect(container.querySelectorAll(".collapse-toggle-btn")).toHaveLength(1);
  });

  it("does not show the collapse toggle in select mode", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    await act(async () => {
      await userEvent.keyboard("a");
    });
    expect(container.querySelectorAll(".collapse-toggle-btn")).toHaveLength(0);
  });

  it("clicking the toggle collapses the group and hides its children", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    expect(container.querySelector("rect#a")).toBeInTheDocument();

    const tgl = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    // hidden children are not rendered; the group renders as a collapsed cell
    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
    expect(container.querySelector("rect#grp")).toBeInTheDocument();

    // clicking again expands
    const tgl2 = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl2.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector("rect#a")).toBeInTheDocument();
  });

  it("omits connection cells for elements hidden by a collapsed group", async () => {
    const data = makeGrouped();
    data.disciplines[0].collapsed = true;
    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("c");
    });
    // The only visible leaf is "c" — no off-diagonal cells exist
    expect(container.querySelectorAll(".connection-cell")).toHaveLength(0);
  });
});

describe("views panel", () => {
  function makeViewData() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"));
    data.disciplines.push(grp, new N2Element("B", "b", "explicit"));
    (data as N2Data & { views?: unknown }).views = [
      { id: "view_1", name: "Collapsed", transform: { k: 1, x: 0, y: 0 }, collapsedIds: ["grp"] },
    ];
    return data;
  }

  it("shows the Views pill in pan mode only", async () => {
    renderDiagramWithData(makeViewData());
    expect(screen.getByTestId("views-pill")).toBeInTheDocument();
    await act(async () => {
      await userEvent.keyboard("a");
    });
    expect(screen.queryByTestId("views-pill")).not.toBeInTheDocument();
  });

  it("pressing a digit applies the saved view's collapse state", async () => {
    const { container } = renderDiagramWithData(makeViewData());
    expect(container.querySelector("rect#a")).toBeInTheDocument();

    await act(async () => {
      await userEvent.keyboard("1");
    });

    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
    expect(container.querySelector("rect#grp")).toBeInTheDocument();
  });
});
