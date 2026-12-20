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

import type { ReactNode } from "react";
import type { ElementDraftSnapshot } from "../application/elementDraft";
import { OptionFields } from "./ConfigurationEditor";

type Configuration = NonNullable<ElementDraftSnapshot["configuration"]>;

function VariableList({ label, names, shapes }: {
  label: string;
  names: string[];
  shapes: Configuration["shapes"];
}) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-medium text-chrome-300">{label} ({names.length})</h4>
      <ul aria-label={label} className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-chrome-100">
        {names.map(name => {
          const shape = shapes[name];
          return (
            <li key={name} className="min-w-0 break-words">
              {name}{Array.isArray(shape) && ` [${shape.join(" × ")}]`}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Placement has only the template's choices. Keep both sides of the
 * resolved interface in view while a long list of options scrolls. */
export default function TemplateSetup({ config, inputs, outputs, setOption, children }: {
  config: Configuration;
  inputs: string[];
  outputs: string[];
  setOption: (name: string, value: string) => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
        {children}
        <OptionFields config={config} set={setOption} />
      </div>
      <section
        aria-label="Variable preview"
        aria-live="polite"
        tabIndex={0}
        className="max-h-[35%] shrink-0 space-y-2 overflow-y-auto border-t border-chrome-700 bg-chrome-950 px-5 py-3"
      >
        <h3 className="label-section text-chrome-400">Preview</h3>
        {config.error ? (
          <p role="alert" className="break-words text-xs text-error-400">{config.error}</p>
        ) : (
          <>
            <VariableList label="Inputs" names={inputs} shapes={config.shapes} />
            <VariableList label="Outputs" names={outputs} shapes={config.shapes} />
          </>
        )}
      </section>
    </>
  );
}
