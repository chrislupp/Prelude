// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { N2Template } from "mdo-n2";
import TemplateMetadataView from "./TemplateMetadataView";
import { setTemplateMetadata } from "../utils/templateMetadata";

function snopt(defaultVersion = ""): N2Template {
  const t = new N2Template("snopt", "SNOPT", "driver");
  setTemplateMetadata(t, { versions: ["7.6", "7.7"], defaultVersion, license: "Proprietary" });
  return t;
}

describe("TemplateMetadataView", () => {
  it("lists the versions and marks the default when asked to", () => {
    render(<TemplateMetadataView template={snopt("7.6")} testIdPrefix="builtin" showVersions />);
    const rows = [...screen.getByTestId("builtin-versions").querySelectorAll("li")].map((li) => li.textContent);
    expect(rows).toEqual(["7.6default", "7.7"]);
  });

  it("marks the latest as the default when the type sets none", () => {
    render(<TemplateMetadataView template={snopt()} testIdPrefix="builtin" showVersions />);
    const rows = [...screen.getByTestId("builtin-versions").querySelectorAll("li")].map((li) => li.textContent);
    expect(rows).toEqual(["7.6", "7.7default"]);
  });

  it("leaves the versions out unless asked, as the element inspector has its own picker", () => {
    render(<TemplateMetadataView template={snopt()} testIdPrefix="element" />);
    expect(screen.queryByTestId("element-versions")).toBeNull();
    expect(screen.getByTestId("element-license")).toHaveTextContent("Proprietary");
  });
});
