// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { N2Element, N2Template } from "mdo-n2";
import { defaultVersionOf, templateMetadata } from "./templateMetadata";

/**
 * Which version of its type an element uses.
 *
 * The versions are the type's (`templateMetadata`); what the element holds is
 * only its choice among them. An element that chose none follows the type's
 * default, so changing the default moves every element that never chose — the
 * choice is recorded only when somebody made one. With no default the type's
 * latest is used, and a type that lists no versions leaves the version
 * unspecified.
 *
 * mdo-n2's `N2Element` has no field for it, so it rides along as an extra
 * property. A saved file writes every linked element's version as resolved
 * here, with the reason beside it (`version`, `versionSource`); see
 * `serializeElement`.
 */
type N2ElementWithVersion = N2Element & { version?: string };

/** What a saved file writes as the version of an element whose type lists none. */
export const UNSPECIFIED_VERSION = "unspecified";

/** The version the element chose, or "" when it follows its type's default. */
export function elementVersion(el: N2Element): string {
  return (el as N2ElementWithVersion).version ?? "";
}

/**
 * Records the element's choice, kept only when `template` lists that version;
 * "" — or a version the type does not have — makes it follow the default.
 */
export function setElementVersion(el: N2Element, version: string, template: N2Template | undefined): void {
  const v = version.trim();
  if (v && template && templateMetadata(template).versions.includes(v)) (el as N2ElementWithVersion).version = v;
  else delete (el as N2ElementWithVersion).version;
}

/** Drops a choice its type no longer lists, so the element falls back to the default. */
export function pruneElementVersion(el: N2Element, template: N2Template | undefined): void {
  setElementVersion(el, elementVersion(el), template);
}

export interface ResolvedVersion {
  /** The version in use; "" when unspecified. */
  version: string;
  /** Why it is that one. */
  source: "chosen" | "default" | "latest" | "unspecified";
}

/** The version the element uses, and why. */
export function resolveElementVersion(el: N2Element, template: N2Template | undefined): ResolvedVersion {
  if (!template) return { version: "", source: "unspecified" };
  const { versions, defaultVersion } = templateMetadata(template);
  const chosen = elementVersion(el);
  if (chosen && versions.includes(chosen)) return { version: chosen, source: "chosen" };
  if (defaultVersion) return { version: defaultVersion, source: "default" };
  const latest = defaultVersionOf(template);
  return latest ? { version: latest, source: "latest" } : { version: "", source: "unspecified" };
}
