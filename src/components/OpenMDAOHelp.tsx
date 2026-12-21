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

import { useState } from "react";
import { strToU8, zipSync } from "fflate";
import metadata from "../../openmdao-report/pyproject.toml?raw";
import report from "../../openmdao-report/prelude_report.py?raw";
import license from "../../LICENSE?raw";
import { saveDialog, writeBinaryFile } from "../utils/desktop";

const filename = "prelude-openmdao.zip";

export default function OpenMDAOHelp() {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    setSaved("");
    try {
      const path = await saveDialog({
        title: "Save OpenMDAO Plugin", defaultPath: filename,
        filters: [{ name: "Python source archive", extensions: ["zip"] }],
      });
      if (!path) return;
      await writeBinaryFile(path, zipSync({
        "pyproject.toml": strToU8(metadata),
        "prelude_report.py": strToU8(report),
        LICENSE: strToU8(license),
      }));
      setSaved(path.split(/[\\/]/).pop() || filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 select-text">
      <p>Generate an editable diagram during your usual OpenMDAO run. This plugin supports serial problems in OpenMDAO 3.x starting with 3.39.</p>
      <button title="Save the OpenMDAO report plugin as a ZIP file" onClick={save} disabled={saving}
        className="rounded-md bg-accent-solid px-3 py-1.5 font-medium text-accent-ink hover:bg-accent-solid-hover disabled:opacity-50">
        Save Plugin…
      </button>
      {saved && <p role="status" className="break-all text-accent-400">Saved {saved}</p>}
      {error && <p role="alert" className="break-words text-error-400">Could not save the plugin. {error}</p>}
      <section className="space-y-2">
        <h3 className="font-semibold text-chrome-100">1. Install once per Python environment</h3>
        <p>Activate your model’s environment and run this command from the ZIP’s folder. Use the filename you saved.</p>
        <code className="block break-all rounded-md bg-chrome-950 p-2">python -m pip install ./{filename}</code>
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold text-chrome-100">2. Enable the report</h3>
        <p>Set <code>OPENMDAO_REPORTS</code> to <code>n2,prelude</code> in your shell or IDE and run your script as usual.
          This replaces the default report list. If your script selects reports, add <code>prelude</code> to its list.</p>
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold text-chrome-100">3. Open the diagram</h3>
        <p>Open <code>prelude.json</code> beside <code>n2.html</code> in the problem’s reports folder.
          Use Save As before editing. OpenMDAO refreshes this folder on the next run.</p>
      </section>
    </div>
  );
}
