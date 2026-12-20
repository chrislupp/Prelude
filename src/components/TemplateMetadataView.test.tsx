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
