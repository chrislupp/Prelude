import { HashRouter, Routes, Route } from "react-router-dom";
import { DiagramProvider } from "./context/DiagramContext";
import { ThemeProvider } from "./context/ThemeContext";
import Home from "./pages/Home";
import N2Diagram from "./pages/N2Diagram";
import TypeEditor from "./pages/TypeEditor";

function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <DiagramProvider>
          <main className="h-screen w-screen">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/diagram" element={<N2Diagram />} />
              <Route path="/types" element={<TypeEditor />} />
            </Routes>
          </main>
        </DiagramProvider>
      </ThemeProvider>
    </HashRouter>
  );
}

export default App;
