import { HashRouter, Routes, Route } from "react-router-dom";
import Home from "./Home";
import N2Diagram from "./N2Diagram";

function App() {
  return (
    <HashRouter>
      <main className="h-screen w-screen">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/diagram" element={<N2Diagram />} />
        </Routes>
      </main>
    </HashRouter>
  );
}

export default App;
