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

import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/**
 * Prelude is cleared for public release as case AFRL-2026-2487, and every
 * first-party source file opens with the header above: copyright, license,
 * the Distribution A statement, and the DoD disclaimers. A file added without
 * it would build, run, and pass every other test, so this one reads them all.
 *
 * The header is this file's own, so changing it here changes what every other
 * file is held to. Package.swift is left out because `cap sync` rewrites it.
 */

const SOURCE = /\.(ts|tsx|mjs|swift|css)$/;
const REGENERATED = new Set(["ios/App/CapApp-SPM/Package.swift"]);

function normalize(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

const own = normalize(readFileSync(new URL(import.meta.url), "utf8"));
const HEADER = own.slice(0, own.indexOf("*/\n") + 3);

function trackedSources(): string[] {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((path) => SOURCE.test(path) && !REGENERATED.has(path));
}

/** The header with each line's comment syntax swapped for HTML's. */
function htmlHeader(): string {
  const lines = HEADER.split("\n").slice(1, -2);
  return ["<!--", ...lines.map((line) => line.replace(/^ {4}/, "  ")), "-->", ""].join("\n");
}

describe("source headers", () => {
  it("carries the case number", () => {
    expect(HEADER).toContain("case number: AFRL-2026-2487.");
    expect(HEADER).toContain("SPDX-License-Identifier: Apache-2.0");
  });

  it("opens every source file", () => {
    const missing = trackedSources().filter((path) => {
      const text = normalize(readFileSync(path, "utf8"));
      const start = text.startsWith("#!") ? text.indexOf("\n") + 1 : 0;
      return !text.startsWith(HEADER, start);
    });
    expect(missing).toEqual([]);
  });

  it("follows the doctype in index.html", () => {
    const text = normalize(readFileSync("index.html", "utf8"));
    expect(text.startsWith("<!doctype html>\n" + htmlHeader())).toBe(true);
  });
});
