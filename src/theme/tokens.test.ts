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
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ACCENT_STEPS, CHROME_STEPS } from "./palette";
import { SEVERITY_COLORS, SEVERITY_STEPS } from "./severity";

/**
 * Tailwind compiles a utility only for a token the theme actually defines, so
 * `text-chrome-500` against a ramp that has no 500 step emits no rule at all.
 * The class name looks right in the markup and in review; the element simply
 * inherits whatever color it was going to have. Four of these shipped in the
 * connection popover, where they rendered as black on a dark panel.
 *
 * Nothing else catches it: TypeScript does not read class strings, the build
 * does not warn, and a component test in jsdom applies no stylesheet. So the
 * source is scanned for references the ramp cannot answer.
 */

const UTILITY_PREFIXES = [
  "text",
  "bg",
  "border",
  "ring",
  "stroke",
  "fill",
  "from",
  "via",
  "to",
  "divide",
  "outline",
  "shadow",
  "placeholder",
  "caret",
  "accent",
  "decoration",
];

const TOKEN_PATTERN = new RegExp(
  `\\b(?:${UTILITY_PREFIXES.join("|")})-(chrome|accent|error|warning)-(\\d+)`,
  "g",
);

const SOURCE_ROOT = join(process.cwd(), "src");

/** This file names a bad token on purpose, in the comment above. */
const SELF = join(SOURCE_ROOT, "theme", "tokens.test.ts");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry) && path !== SELF ? [path] : [];
  });
}

describe("design tokens", () => {
  const defined: Record<string, Set<number>> = {
    chrome: new Set<number>(CHROME_STEPS),
    accent: new Set<number>(ACCENT_STEPS),
    error: new Set<number>(SEVERITY_STEPS),
    warning: new Set<number>(SEVERITY_STEPS),
  };

  it("only references ramp steps the palette defines", () => {
    const unknown: string[] = [];
    for (const file of sourceFiles(SOURCE_ROOT)) {
      const source = readFileSync(file, "utf8");
      for (const [match, ramp, step] of source.matchAll(TOKEN_PATTERN)) {
        if (defined[ramp].has(Number(step))) continue;
        unknown.push(`${relative(SOURCE_ROOT, file)}: ${match}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  // The severity ramps are declared twice — CSS for the utilities, TypeScript
  // for D3 — so a value changed in one place and not the other would draw the
  // panel and the canvas outline in two different reds.
  it("mirrors the severity colors in index.css", () => {
    const css = readFileSync(join(SOURCE_ROOT, "index.css"), "utf8");
    const block = (selector: RegExp) => css.match(selector)?.[1] ?? "";
    const blocks = { dark: block(/@theme\s*\{([^}]*)\}/), light: block(/html\.light\s*\{([^}]*)\}/) };
    for (const [appearance, source] of Object.entries(blocks) as ["dark" | "light", string][]) {
      for (const ramp of ["error", "warning"] as const) {
        for (const step of SEVERITY_STEPS) {
          const declared = source.match(new RegExp(`--color-${ramp}-${step}:\\s*(#[0-9a-f]+)`, "i"))?.[1];
          expect(`${appearance} ${ramp}-${step}: ${declared}`).toBe(`${appearance} ${ramp}-${step}: ${SEVERITY_COLORS[appearance][ramp][step]}`);
        }
      }
    }
  });

  // Guards the guard: a scan that silently matched nothing would pass forever.
  it("scans a source tree that actually uses the ramp", () => {
    const hits = sourceFiles(SOURCE_ROOT)
      .flatMap((file) => [...readFileSync(file, "utf8").matchAll(TOKEN_PATTERN)]);
    expect(hits.length).toBeGreaterThan(100);
  });
});
