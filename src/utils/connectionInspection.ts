// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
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
