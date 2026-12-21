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

import type { DocumentSnapshot } from "./document";
import { addRecentFile } from "../utils/diagramFile";
import { isCloudPath, saveCloudDiagram } from "../utils/cloudDocuments";
import { canExportDocuments, exportDocument, hasFileStorage, saveDialog, writeTextFile } from "../utils/desktop";

/**
 * Writes captured bytes through the existing host file boundary. Null means
 * cancellation. A `cloud:` path is saved through its cloud store, as
 * `saveDiagramFile` does: it rejects with a `CloudError` (`conflict` when the
 * document changed elsewhere since it was read, `signedOut` when no session
 * could be had) and leaves the recent list alone when it does.
 */
export async function saveDocumentSnapshot(snapshot: DocumentSnapshot, path: string | null = snapshot.filePath): Promise<string | null> {
  const { content } = snapshot;
  const fileName = (snapshot.suggestedName ?? "diagram") + ".json";
  if (path && isCloudPath(path)) {
    const saved = await saveCloudDiagram(path, content);
    await addRecentFile(saved);
    return saved;
  }
  if (!hasFileStorage()) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = path?.split("/").pop() ?? fileName;
    a.click();
    URL.revokeObjectURL(url);
    return path ?? fileName;
  }

  let target = path;
  if (!target) {
    if (canExportDocuments()) {
      const exported = await exportDocument(fileName, content);
      if (!exported) return null;
      await addRecentFile(exported);
      return exported;
    }
    target = await saveDialog({ filters: [{ name: "N2 Diagram", extensions: ["json"] }], defaultPath: fileName });
    if (!target) return null;
    if (!target.toLowerCase().endsWith(".json")) target += ".json";
  }
  await writeTextFile(target, content);
  await addRecentFile(target);
  return target;
}
