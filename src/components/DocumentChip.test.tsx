// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { N2Data, N2Element } from "mdo-n2";
import DocumentChip from "./DocumentChip";

function model() {
  const data = new N2Data();
  const a = new N2Element("A", "a", "explicit");
  a.addOutput("x");
  const b = new N2Element("B", "b", "explicit");
  b.addInput("x");
  b.addOutput("y");
  a.addInput("y");
  data.disciplines.push(a, b);
  a.addConnection("b", "x", "x");
  b.addConnection("a", "y", "y");
  return data;
}

describe("DocumentChip", () => {
  // A count of elements as "n × n" says nothing about an N2 diagram, so the
  // chip gives none.
  it("names the open model, and nothing else", () => {
    render(<DocumentChip name="wing" data={model()} dirty={false} />);
    const chip = screen.getByTestId("document-chip");
    expect(chip).toHaveTextContent(/^wing$/);
    expect(screen.getByTestId("spy-glyph")).toBeInTheDocument();
  });

  // Feed-forward above the diagonal in ink, feedback below it in the accent.
  it("draws feedback in the accent", () => {
    const { container } = render(<DocumentChip name="wing" data={model()} dirty={false} />);
    expect(container.querySelectorAll("rect.fill-accent-500")).toHaveLength(1);
    expect(container.querySelectorAll("rect.fill-chrome-100")).toHaveLength(1);
  });

  it("marks unsaved changes", () => {
    render(<DocumentChip name="wing" data={model()} dirty />);
    expect(screen.getByRole("img", { name: "Unsaved changes" })).toBeInTheDocument();
  });

  // It only reports; a chip that took clicks would sit between the pointer
  // and the corner of the diagram.
  it("takes no pointer events and survives an empty diagram", () => {
    render(<DocumentChip name="Untitled Diagram" data={new N2Data()} dirty={false} />);
    const chip = screen.getByTestId("document-chip");
    expect(chip.className).toContain("pointer-events-none");
    expect(screen.queryByTestId("spy-glyph")).toBeNull();
  });
});
