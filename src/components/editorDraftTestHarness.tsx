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

import { useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import type { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import type { DraftDependencies } from "../application/editorDraft";

/** Exercise forms through the real synchronous document/history command boundary. */
export function renderDraft(model: N2Data, build: (deps: DraftDependencies) => ReactNode) {
  function Ready({ deps }: { deps: DraftDependencies }) {
    const [child] = useState(() => build(deps));
    return child;
  }
  function Fixture() {
    const diagram = useDiagram();
    const [ready, setReady] = useState(false);
    useLayoutEffect(() => { diagram.setN2Data(model); setReady(true); }, []);
    return ready ? <Ready deps={diagram} /> : null;
  }
  return render(<DiagramProvider><Fixture /></DiagramProvider>);
}
