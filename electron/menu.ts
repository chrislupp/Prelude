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

import { app, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";

const checkForUpdatesId = "check-for-updates";

export interface AppMenuHandlers {
  onCheckForUpdates: () => void;
  onCommand: (id: string) => void;
}

/**
 * Builds the application menu.
 *
 * Setting an application menu *replaces* Electron's default one. On macOS the
 * Edit menu's roles are what make Cmd+C/Cmd+V/Cmd+A work in a packaged app at
 * all, so the standard roles below are load-bearing, not decoration.
 */
export function buildAppMenu(handlers: AppMenuHandlers): void {
  const fileCommand = (id: string, label: string, accelerator: string): MenuItemConstructorOptions => ({
    id, label, accelerator, enabled: false, click: () => handlers.onCommand(id),
  });
  const isMac = process.platform === "darwin";
  const checkForUpdatesItem: MenuItemConstructorOptions = {
    id: checkForUpdatesId,
    label: "Check for Updates…",
    click: () => handlers.onCheckForUpdates(),
  };

  const template: MenuItemConstructorOptions[] = [
    // The macOS app menu cannot use { role: "appMenu" } and also add an item,
    // so this submenu is spelled out.
    ...(isMac
      ? ([
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              checkForUpdatesItem,
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ] satisfies MenuItemConstructorOptions[])
      : []),
    {
      label: "File",
      submenu: [
        fileCommand("new", "New Diagram", "CmdOrCtrl+N"),
        fileCommand("open", "Open…", "CmdOrCtrl+O"),
        { type: "separator" },
        fileCommand("save", "Save", "CmdOrCtrl+S"),
        fileCommand("save-as", "Save As…", "CmdOrCtrl+Shift+S"),
        { type: "separator" },
        fileCommand("home", "Close Diagram", "CmdOrCtrl+Shift+H"),
        { role: isMac ? "close" : "quit" },
      ],
    },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        ...(isMac ? [] : ([checkForUpdatesItem, { type: "separator" }] satisfies MenuItemConstructorOptions[])),
        { label: "Keyboard Shortcuts", click: () => handlers.onCommand("shortcuts") },
        { label: "OpenMDAO Export…", click: () => handlers.onCommand("openmdao") },
        { label: "Release Notes", click: () => handlers.onCommand("release-notes") },
        { label: "Give Feedback", click: () => handlers.onCommand("feedback") },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Toggles the menu item in place; rebuilding the whole menu flickers. */
export function setCheckForUpdatesEnabled(enabled: boolean): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById(checkForUpdatesId);
  if (item) item.enabled = enabled;
}

/** Only enable commands that the current route handles. */
export function setFileMenuState(home: boolean, diagram: boolean, canSave: boolean): void {
  const menu = Menu.getApplicationMenu();
  for (const id of ["new", "open", "save", "save-as", "home"]) {
    const item = menu?.getMenuItemById(id);
    if (item) item.enabled = id === "home" ? diagram : id === "new" || id === "open" ? home : canSave;
  }
}
