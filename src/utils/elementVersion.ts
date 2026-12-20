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

import type { N2Element, N2Template } from "mdo-n2";
import { templateVersions, versionOf, type VersionedDefinition } from "./templateMetadata";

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
  if (v && template && templateVersions(template).includes(v)) (el as N2ElementWithVersion).version = v;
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
export function resolveElementVersion(el: N2Element, template: VersionedDefinition | undefined): ResolvedVersion {
  if (!template) return { version: "", source: "unspecified" };
  const chosen = elementVersion(el);
  const version = versionOf(template, chosen);
  const source = !version ? "unspecified" : version === chosen ? "chosen" : template.defaultVersion ? "default" : "latest";
  return { version, source };
}
