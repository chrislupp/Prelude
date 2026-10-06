// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import {
  APP_ICON_REACH_ARG,
  appIconFile,
  installedIconFile,
  isAppIcon,
  parseAppIcon,
  parseAppIconReach,
  restoreInstalledIconAtLaunch,
} from "./appIcon";

describe("parseAppIcon", () => {
  it.each(["light", "dark"] as const)("keeps %s", (icon) => {
    expect(parseAppIcon(icon)).toBe(icon);
  });

  // A settings file from before the choice existed has no entry at all, and a
  // hand-edited one can hold anything; both mean the icon that was installed.
  it.each([undefined, null, "", "Dark", "system", 1, {}])("falls back to light for %j", (value) => {
    expect(parseAppIcon(value)).toBe("light");
  });
});

describe("isAppIcon", () => {
  it("accepts only the two icons", () => {
    expect(isAppIcon("light")).toBe(true);
    expect(isAppIcon("dark")).toBe(true);
    expect(isAppIcon("../icon")).toBe(false);
    expect(isAppIcon(undefined)).toBe(false);
  });
});

describe("appIconFile", () => {
  it("gives the Dock the icon drawn on macOS's grid", () => {
    expect(appIconFile("dark", "darwin")).toBe("dock-dark.png");
  });

  it.each(["win32", "linux"])("gives %s windows the full-square tile", (platform) => {
    expect(appIconFile("light", platform)).toBe("window-light.png");
  });
});

describe("parseAppIconReach", () => {
  it("reads the reach the main process appended to the renderer's argv", () => {
    expect(parseAppIconReach(["/path/to/Electron", `${APP_ICON_REACH_ARG}installed`])).toBe("installed");
  });

  // Claiming more than the host does would promise an icon that reverts on quit.
  it.each([[[]], [[`${APP_ICON_REACH_ARG}everywhere`]], [["--installed"]]])("assumes the running app only for %j", (argv) => {
    expect(parseAppIconReach(argv)).toBe("running");
  });
});

describe("installedIconFile", () => {
  it("names the dark icns for a dark choice", () => {
    expect(installedIconFile("dark")).toBe("installed-dark.icns");
  });

  // The bundle's own icon.icns is the light icon, so light means no custom icon.
  it("names nothing for the light icon", () => {
    expect(installedIconFile("light")).toBeNull();
  });
});

describe("restoreInstalledIconAtLaunch", () => {
  it("puts a dark icon back after an update replaced the bundle", () => {
    expect(restoreInstalledIconAtLaunch("dark", false)).toBe(true);
  });

  it("leaves a dark icon that is still in place", () => {
    expect(restoreInstalledIconAtLaunch("dark", true)).toBe(false);
  });

  // A custom icon under a light choice may be one the user pasted in Get Info.
  it("never clears a custom icon at launch", () => {
    expect(restoreInstalledIconAtLaunch("light", true)).toBe(false);
    expect(restoreInstalledIconAtLaunch("light", false)).toBe(false);
  });
});
