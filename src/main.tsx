// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// A reload keeps the route, but the diagram it showed lived in memory and is
// gone. Start every renderer at Home, which is also where unsaved changes from
// a crashed session are offered back.
if (window.location.hash) {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
