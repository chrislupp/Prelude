// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
