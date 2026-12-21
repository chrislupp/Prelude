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

import { StrictMode, useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { NavigationProvider, useNavigation } from "../context/NavigationContext";
import { createLibraryCatalogs } from "./catalog";
import { createLibraryService } from "./library";
import type { LibraryService } from "./library";
import type { NavigationService } from "./navigation";
import { LibraryProvider, useLibraryController } from "./libraryReact";

it("keeps root command/guard authority after route presentation unmounts, including StrictMode", async () => {
  let library!: LibraryService, navigation!: NavigationService;
  const catalogs = createLibraryCatalogs({ templates: async () => [], groups: async () => [], builtins: [] });
  function Presenter() {
    const { service, state } = useLibraryController();
    library = service;
    return <p>{state.typeDraft?.values.name ?? "Library presenter"}</p>;
  }
  function Root() {
    navigation = useNavigation();
    const [service] = useState(() => createLibraryService({ navigation, catalogs, writable: () => true }));
    const [show, setShow] = useState(true);
    return <LibraryProvider service={service}>
      <button title="Remove Library presentation" onClick={() => setShow(false)}>Remove presenter</button>
      {show && <Presenter />}
    </LibraryProvider>;
  }
  const view = render(<StrictMode><MemoryRouter initialEntries={["/library"]}><NavigationProvider><Root /></NavigationProvider></MemoryRouter></StrictMode>);
  await waitFor(() => expect(library.getSnapshot().types.status).toBe("ready"));
  act(() => {
    library.command({ kind: "transition", expectedRevision: library.getSnapshot().intentRevision, intent: { kind: "newType" } });
    const d = library.getSnapshot().typeDraft!;
    library.command({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: { ...d.values, name: "Root-owned draft" } });
  });
  await userEvent.click(screen.getByText("Remove presenter"));
  expect(screen.queryByText("Root-owned draft")).toBeNull();
  expect(library.getSnapshot().typeDraft?.dirty).toBe(true);
  let exit!: ReturnType<NavigationService["request"]>;
  act(() => { exit = navigation.request({ kind: "back" }); });
  expect(library.getSnapshot().decision).toMatchObject({ intent: { kind: "routeExit" } });
  act(() => { library.command({ kind: "resolveDecision", decisionId: library.getSnapshot().decision!.id, approve: false }); });
  expect(await exit).toBe("cancelled");
  act(() => { exit = navigation.request({ kind: "back" }); });
  view.unmount();
  expect(await exit).toBe("stale");
});

it("cleans up a raw-history exit question while retaining the root draft and guarding the next visit", async () => {
  let library!: LibraryService, navigation!: NavigationService;
  const catalogs = createLibraryCatalogs({ templates: async () => [], groups: async () => [], builtins: [] });
  function Presenter() {
    const { state } = useLibraryController();
    return <p>{state.typeDraft?.values.name ?? "Library presenter"}</p>;
  }
  function Root() {
    navigation = useNavigation();
    const navigate = useNavigate();
    const [service] = useState(() => createLibraryService({ navigation, catalogs, writable: () => true }));
    library = service;
    return <LibraryProvider service={service}>
      <button title="Raw history Back" onClick={() => navigate(-1)}>Raw history Back</button>
      <Routes>
        <Route path="/" element={<p>Home</p>} />
        <Route path="/library" element={<Presenter />} />
      </Routes>
    </LibraryProvider>;
  }
  const view = render(<MemoryRouter initialEntries={["/", "/library"]}><NavigationProvider><Root /></NavigationProvider></MemoryRouter>);
  await waitFor(() => expect(library.getSnapshot().types.status).toBe("ready"));
  let exit!: ReturnType<NavigationService["request"]>;
  act(() => {
    library.command({ kind: "transition", expectedRevision: library.getSnapshot().intentRevision, intent: { kind: "newType" } });
    const d = library.getSnapshot().typeDraft!;
    library.command({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: { ...d.values, name: "Retained draft" } });
    exit = navigation.request({ kind: "back" });
  });
  const oldDecision = library.getSnapshot().decision!;
  await userEvent.click(screen.getByText("Raw history Back"));
  expect(screen.getByText("Home")).toBeInTheDocument();
  expect(await exit).toBe("stale");
  expect(library.getSnapshot().decision).toBeNull();
  await act(async () => { expect(await navigation.request({ kind: "route", to: "/library" })).toBe("committed"); });
  expect(screen.getByText("Retained draft")).toBeInTheDocument();
  expect(library.getSnapshot().typeDraft?.dirty).toBe(true);
  act(() => { exit = navigation.request({ kind: "back" }); });
  expect(library.getSnapshot().decision?.id).not.toBe(oldDecision.id);
  act(() => { library.command({ kind: "resolveDecision", decisionId: library.getSnapshot().decision!.id, approve: true }); });
  await act(async () => { expect(await exit).toBe("committed"); });
  expect(screen.getByText("Home")).toBeInTheDocument();
  // Discarded and left through the guard: the next visit starts on the list.
  expect(library.getSnapshot()).toMatchObject({ typeDraft: null, selection: null }); view.unmount();
});
