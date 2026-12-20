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

import { buildVisibilityMap, isCollapsedContainer } from "mdo-n2";
import type { N2Data, N2Element } from "mdo-n2";
import { walkElements, CONTAINER_TYPES } from "./elementTree";
export interface InspectionPair { src: N2Element; tgt: N2Element; conns: { outputName: string; inputName: string }[] }
export function connectionInspectionPairs(data: N2Data): InspectionPair[] {
  const all = walkElements(data.disciplines).map(({ el }) => el), byId = new Map(all.map(el => [el.id, el])), vis = buildVisibilityMap(data.disciplines);
  const pairs = new Map<string, InspectionPair>();
  for (const el of all) for (const c of el.conn) {
    const source = vis.get(el.id) ?? el.id, target = vis.get(c.targetElementId) ?? c.targetElementId;
    if (source === target) continue;
    const src = byId.get(source), tgt = byId.get(target);
    if (!src || !tgt || (CONTAINER_TYPES.has(src.type) && !isCollapsedContainer(src)) || (CONTAINER_TYPES.has(tgt.type) && !isCollapsedContainer(tgt))) continue;
    const key = JSON.stringify([source, target]);
    let pair = pairs.get(key);
    if (!pair) { pair = { src, tgt, conns: [] }; pairs.set(key, pair); }
    if (!pair.conns.some(q => q.outputName === c.outputName && q.inputName === c.inputName)) pair.conns.push({ outputName: c.outputName, inputName: c.inputName });
  }
  return [...pairs.values()];
}
