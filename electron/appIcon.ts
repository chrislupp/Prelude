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

/** The two versions of the app icon: the light tile, and the dark one. */
export type AppIcon = "light" | "dark";

export const APP_ICONS: readonly AppIcon[] = ["light", "dark"];

/** The icon every installer ships, and what anything unrecognised falls back to. */
export const DEFAULT_APP_ICON: AppIcon = "light";

export function isAppIcon(value: unknown): value is AppIcon {
  return APP_ICONS.includes(value as AppIcon);
}

export function parseAppIcon(value: unknown): AppIcon {
  return isAppIcon(value) ? value : DEFAULT_APP_ICON;
}

/**
 * The file in build/app-icons the running app shows for an icon. The Dock
 * draws every icon on macOS's grid, inset with its own shadow, so a tile that
 * filled its square would stand out as oversized there; a window or taskbar
 * icon on Windows and Linux is expected to fill it.
 */
export function appIconFile(icon: AppIcon, platform: string): string {
  return `${platform === "darwin" ? "dock" : "window"}-${icon}.png`;
}

/**
 * How far a choice reaches on the desktop: the Dock or taskbar icon while the
 * app runs, or also the icon the system shows once it quits.
 */
export type AppIconReach = "running" | "installed";

/**
 * Carries the reach from the main process to the sandboxed preload, which
 * cannot ask for it synchronously and must answer capabilities synchronously.
 */
export const APP_ICON_REACH_ARG = "--prelude-app-icon-reach=";

export function parseAppIconReach(argv: readonly string[]): AppIconReach {
  const value = argv.find((arg) => arg.startsWith(APP_ICON_REACH_ARG))?.slice(APP_ICON_REACH_ARG.length);
  return value === "installed" ? "installed" : "running";
}

/**
 * The image the installed bundle carries as its custom icon, from
 * build/app-icons, or null for the light icon — which is no custom icon at
 * all, since the bundle's own icon.icns already is it.
 */
export function installedIconFile(icon: AppIcon): string | null {
  return icon === DEFAULT_APP_ICON ? null : `installed-${icon}.icns`;
}

/**
 * Whether launch should put the dark icon back on the installed bundle. An
 * update replaces the whole bundle, custom icon and all, so a dark choice finds
 * it gone. Nothing is ever cleared at launch: a custom icon found then may be
 * one the user pasted in Get Info, and only choosing light in Settings says to
 * remove it.
 */
export function restoreInstalledIconAtLaunch(icon: AppIcon, hasCustomIcon: boolean): boolean {
  return icon !== DEFAULT_APP_ICON && !hasCustomIcon;
}
