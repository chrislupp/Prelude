// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { HashRouter, Routes, Route } from "react-router";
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
import TypeEditor from "./pages/TypeEditor";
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
                                    <Route path="/types" element={<TypeEditor />} />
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
