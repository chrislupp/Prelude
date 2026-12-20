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

import { app } from "electron";
import { execFile } from "node:child_process";
import { constants, promises as fs } from "node:fs";
import { basename, join, resolve } from "node:path";

/**
 * The icon Finder, Launchpad, and the Dock show for Prelude when it isn't
 * running.
 *
 * Set the way Finder's Get Info sets a pasted icon: NSWorkspace stores it
 * beside the bundle's signed contents — an `Icon\r` file and a Finder flag on
 * the .app directory — and never inside Contents/. The seal is untouched, so
 * `codesign --verify` still passes; only `--strict` objects, to the Finder flag.
 * Clearing the icon removes both and restores the bundle exactly. Writing into
 * Contents/Resources instead would break the seal.
 *
 * Only a packaged macOS app has a bundle of its own to mark: in dev the bundle
 * is Electron's, inside node_modules.
 */

// NSWorkspace is reached through osascript's Objective-C bridge rather than a
// native module. The bundle and image arrive as arguments, never spliced into
// the script, and an empty image path means nil: remove the custom icon.
const SET_ICON_SCRIPT = `
ObjC.import("AppKit");
function run(argv) {
  const image = argv[1] ? $.NSImage.alloc.initWithContentsOfFile(argv[1]) : $();
  if (argv[1] && image.isNil()) return "unreadable";
  return $.NSWorkspace.sharedWorkspace.setIconForFileOptions(image, argv[0], 0) ? "ok" : "failed";
}`;

/**
 * The installed .app, when this is a packaged macOS app whose bundle it can
 * write to. A bundle that can't be written — installed by another user, or run
 * from a disk image or a translocated copy in Downloads — reports null, and the
 * choice reaches only the running app.
 */
export async function writableAppBundle(): Promise<string | null> {
  if (process.platform !== "darwin" || !app.isPackaged) return null;
  // The executable is <bundle>.app/Contents/MacOS/<name>.
  const bundle = resolve(app.getPath("exe"), "../../..");
  if (!basename(bundle).endsWith(".app")) return null;
  try {
    await fs.access(bundle, constants.W_OK);
    return bundle;
  } catch {
    return null;
  }
}

export async function hasCustomIcon(bundle: string): Promise<boolean> {
  try {
    await fs.access(join(bundle, "Icon\r"));
    return true;
  } catch {
    return false;
  }
}

/** Sets the bundle's custom icon, or removes it when `iconFile` is null. */
export function setBundleIcon(bundle: string, iconFile: string | null): Promise<boolean> {
  return new Promise((done) => {
    execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", SET_ICON_SCRIPT, bundle, iconFile ?? ""],
      { timeout: 10_000 },
      (error, stdout) => done(!error && stdout.trim() === "ok"),
    );
  });
}
