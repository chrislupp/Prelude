// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ACCENT_STEPS, CHROME_STEPS } from "./palette";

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
  `\\b(?:${UTILITY_PREFIXES.join("|")})-(chrome|accent)-(\\d+)`,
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
  const defined = {
    chrome: new Set<number>(CHROME_STEPS),
    accent: new Set<number>(ACCENT_STEPS),
  };

  it("only references ramp steps the palette defines", () => {
    const unknown: string[] = [];
    for (const file of sourceFiles(SOURCE_ROOT)) {
      const source = readFileSync(file, "utf8");
      for (const [match, ramp, step] of source.matchAll(TOKEN_PATTERN)) {
        if (defined[ramp as "chrome" | "accent"].has(Number(step))) continue;
        unknown.push(`${relative(SOURCE_ROOT, file)}: ${match}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  // Guards the guard: a scan that silently matched nothing would pass forever.
  it("scans a source tree that actually uses the ramp", () => {
    const hits = sourceFiles(SOURCE_ROOT)
      .flatMap((file) => [...readFileSync(file, "utf8").matchAll(TOKEN_PATTERN)]);
    expect(hits.length).toBeGreaterThan(100);
  });
});
