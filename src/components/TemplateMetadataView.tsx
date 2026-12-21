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

import type { N2Template } from "mdo-n2";
import { defaultVersionOf, templateMetadata } from "../utils/templateMetadata";

/**
 * Where a type comes from — origin, authors, license — to be read, not edited:
 * in the element inspector, where these belong to the element's type rather
 * than to the element, and for a built-in type, which is read-only. Each field
 * appears only when the type records it, and nothing at all when it records
 * none. `TemplateFields` has the editable form.
 *
 * `showVersions` lists the type's versions and which is the default. The
 * element inspector leaves it off: it has a picker for the element's own.
 */
export default function TemplateMetadataView({
  template,
  testIdPrefix,
  showVersions = false,
}: {
  template: N2Template;
  testIdPrefix: string;
  showVersions?: boolean;
}) {
  const { origin, authors, license, versions } = templateMetadata(template);
  const fallback = defaultVersionOf(template);
  const label = "mb-1.5 block label-section text-chrome-400";
  return (
    <>
      {showVersions && versions.length > 0 && (
        <>
          <h3 className={label}>Versions</h3>
          <ul className="mb-4 font-mono text-xs text-chrome-200 select-text" data-testid={`${testIdPrefix}-versions`}>
            {versions.map((v) => (
              <li key={v} className="py-0.5">
                {v}
                {v === fallback && <span className="ml-2 font-sans text-[11px] text-chrome-400">default</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {origin && (
        <>
          <h3 className={label}>Origin</h3>
          <p className="mb-4 break-all font-mono text-xs text-chrome-200 select-text" data-testid={`${testIdPrefix}-origin`}>
            {origin}
          </p>
        </>
      )}
      {authors.length > 0 && (
        <>
          <h3 className={label}>{authors.length === 1 ? "Author" : "Authors"}</h3>
          <ul className="mb-4 text-[13px] text-chrome-200 select-text" data-testid={`${testIdPrefix}-authors`}>
            {authors.map((author) => (
              <li key={author}>{author}</li>
            ))}
          </ul>
        </>
      )}
      {license && (
        <>
          <h3 className={label}>License</h3>
          <p className="mb-4 break-all text-[13px] text-chrome-200 select-text" data-testid={`${testIdPrefix}-license`}>
            {license}
          </p>
        </>
      )}
    </>
  );
}
