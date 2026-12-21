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
import ts from "typescript";

/**
 * Every button says what it does when the pointer rests on it — the icon-only
 * ones most of all, but the labelled ones too, since a label names an action
 * without always saying what it acts on. A `title` is the one tooltip that
 * works the same on every host, so every `<button>` carries one.
 *
 * Nothing else would catch a missing one: it renders, it clicks, and a test
 * that finds the button by its accessible name passes either way. So the
 * source is parsed — not pattern-matched, since an inline `() => …` handler
 * puts a `>` inside the tag — and every button element checked.
 */

const SOURCE_ROOT = join(process.cwd(), "src");

function componentFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return componentFiles(path);
    return entry.endsWith(".tsx") && !entry.includes(".test.") ? [path] : [];
  });
}

/**
 * Whether an expression can come out as no title at all: `undefined`, `null`,
 * "", or a branch that yields one. Anything else — a name, a call, text with
 * a piece spliced in — is taken to say something.
 */
function canBeEmpty(expression: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(expression)) return canBeEmpty(expression.expression);
  if (expression.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isIdentifier(expression)) return expression.text === "undefined";
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) return expression.text === "";
  if (ts.isConditionalExpression(expression)) return canBeEmpty(expression.whenTrue) || canBeEmpty(expression.whenFalse);
  if (ts.isBinaryExpression(expression)) {
    const op = expression.operatorToken.kind;
    // `a || b` and `a ?? b` fall through to b; `a && b` can stop at a falsy a
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return canBeEmpty(expression.right);
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return true;
  }
  return false;
}

/**
 * `file:line` for every button in the file — a `<button>`, or anything with
 * `role="button"` — whose `title` is missing or can come out empty. A title
 * that is `undefined` in the common case passes a presence check and shows
 * nothing, which is how four of them hid until this looked at the value.
 */
function untitledButtons(file: string, text = readFileSync(file, "utf8")): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const attributes = node.attributes.properties;
      const attribute = (name: string) =>
        attributes.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(source) === name);
      const role = attribute("role")?.initializer;
      const isButton =
        node.tagName.getText(source) === "button" || (role !== undefined && ts.isStringLiteral(role) && role.text === "button");
      if (!isButton) {
        ts.forEachChild(node, visit);
        return;
      }
      const spread = attributes.some((a) => ts.isJsxSpreadAttribute(a));
      const title = attribute("title");
      const value = title?.initializer;
      const titled =
        spread ||
        (value !== undefined &&
          (ts.isStringLiteral(value) ? value.text !== "" : !(ts.isJsxExpression(value) && value.expression && canBeEmpty(value.expression))));
      if (!titled) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        found.push(`${relative(SOURCE_ROOT, file)}:${line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("tooltips", () => {
  it("gives every button a title that is never empty", () => {
    expect(componentFiles(SOURCE_ROOT).flatMap((file) => untitledButtons(file))).toEqual([]);
  });

  // Guards the guard: each case is a way a button has gone, or could go,
  // without a tooltip — and one that has text around an empty branch, which
  // always shows something and must not be flagged.
  it("flags a missing, empty, or sometimes-undefined title, and nothing else", () => {
    const check = (jsx: string) => untitledButtons(join(SOURCE_ROOT, "Example.tsx"), `const x = ${jsx};`).length > 0;
    expect(check(`<button onClick={() => go()}>Go</button>`)).toBe(true);
    expect(check(`<button title="">Go</button>`)).toBe(true);
    expect(check(`<button title={editable ? undefined : "Desktop only"}>Go</button>`)).toBe(true);
    expect(check(`<button title={note || undefined}>Go</button>`)).toBe(true);
    expect(check(`<span role="button" onClick={go}>Go</span>`)).toBe(true);
    expect(check(`<button title="Go somewhere">Go</button>`)).toBe(false);
    expect(check(`<button title={\`Go to \${name}\${i < 9 ? \` (\${i + 1})\` : ""}\`}>Go</button>`)).toBe(false);
    expect(check(`<button title={note || \`Place \${name}\`}>Go</button>`)).toBe(false);
  });

  // Guards the guard: a parse that silently found no buttons would pass forever.
  it("finds the app's buttons", () => {
    const buttons = componentFiles(SOURCE_ROOT).reduce((n, file) => {
      const text = readFileSync(file, "utf8");
      return n + (text.match(/<button\b/g)?.length ?? 0);
    }, 0);
    expect(buttons).toBeGreaterThan(100);
  });
});
