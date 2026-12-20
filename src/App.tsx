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

import { HashRouter, Navigate, Routes, Route } from "react-router";
import { NativeEditorFormsProvider } from "./hooks/useNativeEditorForms";
import { NativeSettingsProvider } from "./hooks/useNativeSettings";
import { SettingsProvider } from "./context/SettingsContext";
import { NativeLibraryProvider } from "./hooks/useNativeLibrary";
import { LibraryProvider } from "./application/libraryReact";
import { EditorDraftProvider } from "./context/EditorDraftContext";
import { EditorProvider } from "./context/EditorContext";
import { DiagramProvider } from "./context/DiagramContext";
import { DiagramStyleProvider } from "./context/DiagramStyleContext";
import { ThemeProvider } from "./context/ThemeContext";
import { UpdateProvider } from "./context/UpdateContext";
import UpdateNotice from "./components/UpdateNotice";
import TooltipLayer from "./components/TooltipLayer";
import DocumentGuard from "./components/DocumentGuard";
import AppMenuBridge from "./components/AppMenuBridge";
import ErrorBoundary from "./components/ErrorBoundary";
import Home from "./pages/Home";
import N2Diagram from "./pages/N2Diagram";
import LibraryEditor from "./pages/LibraryEditor";
import Settings from "./pages/Settings";
import { NavigationProvider, NavigationDocumentGuard } from "./context/NavigationContext";

function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <UpdateProvider>
          <DiagramStyleProvider>
            <DiagramProvider>
              {/* The shared services and draft providers stand above the routes
                  and the error boundary, so a native surface that replaces a
                  route's DOM, or a page that throws, takes none of them down. */}
              <NavigationProvider>
                <SettingsProvider>
                  <EditorProvider>
                    <EditorDraftProvider>
                      <NavigationDocumentGuard />
                      <LibraryProvider>
                        <NativeLibraryProvider>
                          <NativeSettingsProvider>
                            <NativeEditorFormsProvider>
                              <main className="h-screen w-screen">
                                <ErrorBoundary>
                                  <Routes>
                                    <Route path="/" element={<Home />} />
                                    <Route path="/diagram" element={<N2Diagram />} />
                                    {/* The diagram's types are a tab of the Library now; the old
                                        path still lands there, on that tab. */}
                                    <Route path="/types" element={<Navigate to="/library" replace state={{ from: "/diagram" }} />} />
                                    <Route path="/library" element={<LibraryEditor />} />
                                    <Route path="/settings" element={<Settings />} />
                                  </Routes>
                                </ErrorBoundary>
                                <DocumentGuard />
                                <AppMenuBridge />
                                <UpdateNotice />
                                <TooltipLayer />
                              </main>
                            </NativeEditorFormsProvider>
                          </NativeSettingsProvider>
                        </NativeLibraryProvider>
                      </LibraryProvider>
                    </EditorDraftProvider>
                  </EditorProvider>
                </SettingsProvider>
              </NavigationProvider>
            </DiagramProvider>
          </DiagramStyleProvider>
        </UpdateProvider>
      </ThemeProvider>
    </HashRouter>
  );
}

export default App;
