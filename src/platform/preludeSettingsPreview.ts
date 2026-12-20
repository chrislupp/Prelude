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

import type { SettingsController } from "../application/settings";
import type { DiagramStyleContextValue } from "../context/DiagramStyleContext";
import { renderStyleSpecimenPNG } from "../utils/styleSpecimen";
import type { SettingsPreviewAsset, SettingsPreviewRequest } from "./preludeSettingsContract";

/** Captures private renderer inputs in TS. No native sparse-model reconstruction. */
export function createSettingsPreviewProducer(controller: SettingsController, getStyle: DiagramStyleContextValue["getCurrent"], render = renderStyleSpecimenPNG) {
  const cache = new Map<string, Promise<SettingsPreviewAsset | null>>();
  let epoch = new AbortController(), revision = -1, disposed = false;
  function invalidate() { epoch.abort(); epoch = new AbortController(); cache.clear(); }
  return {
    request(request: SettingsPreviewRequest): Promise<SettingsPreviewAsset | null> {
      const snapshot = controller.getSnapshot();
      if (disposed || !snapshot.active || request.previewRevision !== snapshot.style.preview.revision || request.width < 64 || request.width > 1024 || request.height < 64 || request.height > 768 || !Number.isInteger(request.width) || !Number.isInteger(request.height)) return Promise.resolve(null);
      if (revision !== request.previewRevision) { invalidate(); revision = request.previewRevision; }
      const style = getStyle();
      const subject = request.subject === "current" ? style.active : style.templates.find(p => p.id === request.subject);
      if (!subject) return Promise.resolve(null);
      const key = JSON.stringify(request);
      if (cache.has(key)) return cache.get(key)!;
      // Bound raster work/cache per revision, including adversarial repeated sizes.
      if (cache.size >= 64) return Promise.resolve(null);
      const signal = epoch.signal;
      const dark = snapshot.appearance.resolved === "dark";
      const palette = snapshot.appearance.palettes.find(p => p.id === snapshot.appearance.paletteId);
      const background = dark ? palette?.modes.dark.chrome[950] ?? "#111111" : "#ffffff";
      const pending = render(structuredClone(subject.style), { ...subject.boundary }, dark, background, request.width, request.height, signal).catch(() => null).then(png => {
        const now = controller.getSnapshot();
        if (disposed || signal.aborted || !now.active || now.controllerId !== snapshot.controllerId || now.style.preview.revision !== request.previewRevision) return null;
        return { subject: request.subject, previewRevision: request.previewRevision, width: request.width, height: request.height, png };
      });
      cache.set(key, pending); return pending;
    },
    dispose() { disposed = true; invalidate(); },
  };
}
