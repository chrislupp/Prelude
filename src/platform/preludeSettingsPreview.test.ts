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

import { describe, it, expect, vi } from "vitest";
import fixture from "../../docs/plans/fixtures/native-settings-snapshot.json";
import type { SettingsController, SettingsSnapshot } from "../application/settings";
import type { DiagramStyleContextValue } from "../context/DiagramStyleContext";
import { createSettingsPreviewProducer } from "./preludeSettingsPreview";
const req = { kind: "preview" as const, subject: "current", previewRevision: fixture.style.preview.revision, width: 640, height: 480 };
function setup() {
  let snapshot = structuredClone(fixture) as SettingsSnapshot;
  const getStyle: DiagramStyleContextValue["getCurrent"] = () => ({ active: { baseId: "classic", custom: false, style: {}, boundary: { groupStroke: "#123456", groupDash: "4 2" } }, templates: [{ id: "classic", name: "Classic", style: { text: { fontSize: 22 } }, builtin: true, boundary: { groupStroke: "#654321", groupDash: "" } }], revision: 0, templatesReady: true });
  const render = vi.fn(async (..._args: Parameters<typeof import("../utils/styleSpecimen").renderStyleSpecimenPNG>): Promise<string | null> => "iVBORw0KGgo=");
  const controller = { getSnapshot: () => snapshot } as SettingsController;
  return { producer: createSettingsPreviewProducer(controller, getStyle, render), render, set: (v: SettingsSnapshot) => { snapshot = v; }, get: () => snapshot };
}
describe("trusted Settings specimen assets", () => {
  it("captures current/preset sparse input and boundary in TS, uses the resolved palette and dimensions, caches bounded requests", async () => {
    const h = setup(); const first = await h.producer.request(req); expect(first).toMatchObject({ subject: "current", width: 640, height: 480 }); await h.producer.request(req); expect(h.render).toHaveBeenCalledTimes(1);
    await h.producer.request({ ...req, subject: "classic" }); expect(h.render.mock.calls[1]).toEqual([ { text: { fontSize: 22 } }, { groupStroke: "#654321", groupDash: "" }, true, fixture.appearance.palettes.find(p => p.id === fixture.appearance.paletteId)!.modes.dark.chrome[950], 640, 480, expect.any(AbortSignal) ]); h.producer.dispose();
  });
  it("rejects stale theme/style/preset revisions, arbitrary URLs, oversized raster work and disposed owners", async () => {
    const h = setup(); for (const r of [{ ...req, subject: "file:///a" }, { ...req, previewRevision: -1 }, { ...req, width: 1025 }]) expect(await h.producer.request(r)).toBeNull(); expect(h.render).not.toHaveBeenCalled();
    let finish!: (v: string | null) => void; h.render.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })); const pending = h.producer.request(req); h.set({ ...h.get(), style: { ...h.get().style, preview: { revision: req.previewRevision + 1, state: "renderer-required" } } }); finish("iVBORw0KGgo="); expect(await pending).toBeNull();
    h.producer.dispose(); expect(await h.producer.request({ ...req, previewRevision: req.previewRevision + 1 })).toBeNull();
  });
  it("fails accessibly when renderer fails and cancels pending work on disposal", async () => {
    const h = setup(); h.render.mockRejectedValueOnce(new Error("canvas failed")); expect(await h.producer.request(req)).toMatchObject({ png: null });
    let finish!: (v: string | null) => void; h.render.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })); const pending = h.producer.request({ ...req, subject: "classic" }); h.producer.dispose(); finish("iVBORw0KGgo="); expect(await pending).toBeNull();
  });
});
