// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
    a.download = path?.split("/").pop() ?? "diagram.json";
    a.click();
    URL.revokeObjectURL(url);
    return path ?? "diagram.json";
  }

  let target = path;
  if (!target) {
    if (canExportDocuments()) {
      const exported = await exportDocument("diagram.json", content);
      if (!exported) return null;
      await addRecentFile(exported);
      return exported;
    }
    target = await saveDialog({ filters: [{ name: "N2 Diagram", extensions: ["json"] }], defaultPath: "diagram.json" });
    if (!target) return null;
    if (!target.endsWith(".json")) target += ".json";
  }
  await writeTextFile(target, content);
  await addRecentFile(target);
  return target;
}
