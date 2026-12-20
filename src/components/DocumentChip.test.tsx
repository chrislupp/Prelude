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
