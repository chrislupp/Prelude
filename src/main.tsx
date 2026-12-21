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

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { installInputKind } from "./utils/inputKind";
import { installKeyboardInset } from "./utils/keyboardInset";
import { installTabFocus } from "./utils/tabFocus";
import { tabSkipsButtons } from "./utils/desktop";

// Before the first render: the stylesheet's hover variant and the first
// screen's shortcut labels both read what these find.
installInputKind();
installKeyboardInset();
if (tabSkipsButtons()) installTabFocus();

// A reload keeps the route, but the diagram it showed lived in memory and is
// gone. Start every renderer at Home, which is also where unsaved changes from
// a crashed session are offered back.
if (window.location.hash) {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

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
