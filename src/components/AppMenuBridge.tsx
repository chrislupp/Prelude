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

import { lazy, Suspense, useEffect, useState } from "react";
import { useDiagram } from "../context/DiagramContext";
import { useLocation } from "react-router";
import {
  enabledCommands,
  isEditingText,
  menuChecked,
  menuRoute,
  nativeMenu,
  onMenuCheckedChange,
  runMenuCommand,
  singleKeyCommands,
} from "../utils/appMenu";
import { onAppMenuCommand, setAppMenu, setAppMenuState } from "../utils/desktop";

const DesktopHelp = lazy(() => import("./DesktopHelp"));

/**
 * Hands the host its menu bar and keeps it current: which commands apply on
 * this page, which modes are on, and whether a text field has the keys. Runs
 * the commands that come back, including offline desktop Help.
 */
export default function AppMenuBridge() {
  const [help, setHelp] = useState<"shortcuts" | "openmdao" | "release-notes" | "feedback" | null>(null);
  const { pathname } = useLocation();
  const { isTutorial } = useDiagram();
  const [checked, setChecked] = useState(menuChecked);
  const [editingText, setEditingText] = useState(() => isEditingText(document.activeElement));

  useEffect(() => {
    setAppMenu(nativeMenu());
    return onAppMenuCommand((id) => {
      if (id === "shortcuts" || id === "openmdao" || id === "release-notes" || id === "feedback") setHelp(id);
      else if (!document.querySelector("dialog[open]")) runMenuCommand(id);
    });
  }, []);

  useEffect(() => onMenuCheckedChange(() => setChecked(menuChecked())), []);

  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => setEditingText(isEditingText(e.target as Element | null));
    // Focus leaving a field without landing anywhere fires no focusin.
    const onFocusOut = (e: FocusEvent) => setEditingText(isEditingText(e.relatedTarget as Element | null));
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const route = menuRoute(pathname);
  useEffect(() => {
    const singleKey = singleKeyCommands();
    const enabled = enabledCommands(route).filter((id) => {
      if (isTutorial && (id === "save" || id === "save-as")) return false;
      return !(editingText && singleKey.includes(id));
    });
    setAppMenuState({ enabled, checked: route === "diagram" ? checked : [], editingText });
  }, [route, checked, editingText, isTutorial]);

  return help && <Suspense><DesktopHelp topic={help} onClose={() => setHelp(null)} /></Suspense>;
}
