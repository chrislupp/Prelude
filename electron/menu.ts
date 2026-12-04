// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { app, Menu } from "electron";
import type { MenuItemConstructorOptions } from "electron";

const checkForUpdatesId = "check-for-updates";

export interface AppMenuHandlers {
  onCheckForUpdates: () => void;
  onOpenReleasePage: () => void;
  /** Opens the keyboard-shortcuts page of the documentation. */
  onOpenShortcuts: () => void;
}

/**
 * Builds the application menu.
 *
 * Setting an application menu *replaces* Electron's default one. On macOS the
 * Edit menu's roles are what make Cmd+C/Cmd+V/Cmd+A work in a packaged app at
 * all, so the standard roles below are load-bearing, not decoration.
 */
export function buildAppMenu(handlers: AppMenuHandlers): void {
  const isMac = process.platform === "darwin";
  const checkForUpdatesItem: MenuItemConstructorOptions = {
    id: checkForUpdatesId,
    label: "Check for Updates…",
    click: () => handlers.onCheckForUpdates(),
  };

  const template: MenuItemConstructorOptions[] = [
    // The macOS app menu cannot use { role: "appMenu" } and also add an item,
    // so this one submenu is spelled out. Everything else stays a role.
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
    { role: "fileMenu" },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        ...(isMac ? [] : ([checkForUpdatesItem, { type: "separator" }] satisfies MenuItemConstructorOptions[])),
        // The same page the iPadOS Help menu opens.
        { label: "Keyboard Shortcuts", click: () => handlers.onOpenShortcuts() },
        { label: "Release Notes", click: () => handlers.onOpenReleasePage() },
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
