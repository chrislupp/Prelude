import { HashRouter, Routes, Route } from "react-router-dom";
import { DiagramProvider } from "./context/DiagramContext";
import { DiagramStyleProvider } from "./context/DiagramStyleContext";
import { ThemeProvider } from "./context/ThemeContext";
import Home from "./pages/Home";
import N2Diagram from "./pages/N2Diagram";
import TypeEditor from "./pages/TypeEditor";
import LibraryEditor from "./pages/LibraryEditor";

function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider>
            <main className="h-screen w-screen">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/diagram" element={<N2Diagram />} />
                <Route path="/types" element={<TypeEditor />} />
                <Route path="/library" element={<LibraryEditor />} />
              </Routes>
            </main>
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </HashRouter>
  );
}

export default App;
