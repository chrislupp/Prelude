import { HashRouter, Routes, Route } from "react-router-dom";
import { DiagramProvider } from "./context/DiagramContext";
import Home from "./pages/Home";
import N2Diagram from "./pages/N2Diagram";

function App() {
  return (
    <HashRouter>
      <DiagramProvider>
        <main className="h-screen w-screen">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/diagram" element={<N2Diagram />} />
          </Routes>
        </main>
      </DiagramProvider>
    </HashRouter>
  );
}

export default App;
