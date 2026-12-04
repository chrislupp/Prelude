// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { HashRouter, Navigate, Routes, Route } from "react-router";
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

function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <UpdateProvider>
          <DiagramStyleProvider>
            <DiagramProvider>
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
            </DiagramProvider>
          </DiagramStyleProvider>
        </UpdateProvider>
      </ThemeProvider>
    </HashRouter>
  );
}

export default App;
