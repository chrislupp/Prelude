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

import { convert, parseDottedPath, validateInput } from "mdo-n2";
import type { N2Data, N2Element, N2ConnectionInput, N2DisciplineInput, N2TemplateInput } from "mdo-n2";
import { serializeElement, applyExtraFields } from "./diagramFile";
import type { DiagramJSON } from "./diagramFile";
import { managesInterface, inactiveOf } from "./configuredElements";
import type { InstanceFields } from "./configuredElements";
import { uniqueTemplateName } from "./templateNaming";
import { linkTemplate } from "./diagramTemplates";
import { copyTemplate, serializeTemplate } from "./templateMetadata";
import { pruneElementVersion } from "./elementVersion";
import { CONTAINER_TYPES, walkElements } from "./elementTree";
import { numberedElementId } from "./elementNaming";

/**
 * A group saved for reuse.
 *
 * The stored form is a diagram file holding exactly one top-level element, plus
 * a `prelude` block naming what it is. That is deliberate: `validateInput`
 * already validates it, `convert` already loads it, and `renderDiagramPreview`
 * already draws it in the app's own style. A bespoke format would need all
 * three written again, and a thumbnail that disagreed with the canvas would be
 * worse than none.
 */

export const GROUP_FILE_VERSION = 1;

export interface GroupFileMeta {
  kind: "group";
  version: number;
  description?: string;
}

export interface GroupFileJSON extends DiagramJSON {
  prelude: GroupFileMeta;
}

export interface GroupSnapshot {
  json: GroupFileJSON;
  /** Elements inside the group, the group itself included. */
  elementCount: number;
  /** Connections wholly inside the group, which the file keeps. */
  connectionCount: number;
  /** Connections crossing the boundary, which it cannot. */
  droppedConnections: number;
}

/** Ids of an element and everything beneath it. */
function subtreeIds(el: N2Element): Set<string> {
  return new Set([el.id, ...walkElements(el.children).map((e) => e.el.id)]);
}

/** A connection input's sinks as written; the field may hold one or several. */
function sinkPaths(conn: N2ConnectionInput): string[] {
  return Array.isArray(conn.sink) ? conn.sink : [conn.sink];
}

/**
 * Captures a container and its subtree as a reusable group.
 *
 * Only connections with both ends inside the group come along. A connection to
 * an element outside it names something the next diagram will not have, so
 * there is nothing to reconnect it to — the ports stay on the elements, and
 * rewiring is a click per connection once the group is placed. The count is
 * reported rather than swallowed so the save dialog can say so up front.
 *
 * Returns null when the id is not a container: only groups and partitions have
 * a boundary to save.
 */
export function snapshotGroup(data: N2Data, elementId: string): GroupSnapshot | null {
  const entry = walkElements(data.disciplines).find((e) => e.el.id === elementId);
  if (!entry || !CONTAINER_TYPES.has(entry.el.type)) return null;

  const el = entry.el;
  const inside = subtreeIds(el);

  const collected: N2ConnectionInput[] = [];
  // Every solver needs an explicit id so a second copy can remap all members.
  const discipline = serializeElement(el, collected, data.templates, "explicit");

  let dropped = 0;
  const internal = (disc: N2DisciplineInput) => {
    const fields = disc as InstanceFields;
    if (fields.inactiveConnections) {
      const links = fields.inactiveConnections.filter(c => inside.has(c.targetElementId));
      dropped += fields.inactiveConnections.length - links.length;
      if (links.length) fields.inactiveConnections = links;
      else delete fields.inactiveConnections;
    }
    disc.disciplines?.forEach(internal);
  };
  internal(discipline);
  const kept: N2ConnectionInput[] = [];
  for (const conn of collected) {
    const sinks = sinkPaths(conn);
    const insideSinks = sinks.filter((path) => inside.has(parseDottedPath(path).elementId));
    dropped += sinks.length - insideSinks.length;
    if (!inside.has(parseDottedPath(conn.source).elementId) || insideSinks.length === 0) continue;
    kept.push({ source: conn.source, sink: insideSinks.length === 1 ? insideSinks[0] : insideSinks });
  }

  // Connections into the group are sourced by elements outside it, so
  // serializing the subtree never sees them. They are just as lost, and a
  // warning that counted only half of them would understate the damage.
  for (const { el: other } of walkElements(data.disciplines)) {
    if (inside.has(other.id)) continue;
    for (const c of [...other.conn, ...inactiveOf(other)]) {
      if (inside.has(c.targetElementId)) dropped++;
    }
  }

  const usedTemplateIds = new Set(
    [el, ...walkElements(el.children).map((e) => e.el)]
      .map((e) => e.templateId)
      .filter((id): id is string => typeof id === "string"),
  );
  const templates: N2TemplateInput[] = data.templates
    .filter((t) => usedTemplateIds.has(t.id))
    .map(serializeTemplate);

  const json: GroupFileJSON = {
    prelude: { kind: "group", version: GROUP_FILE_VERSION },
    disciplines: [discipline],
  };
  if (kept.length > 0) json.connections = kept;
  if (templates.length > 0) json.templates = templates;

  return {
    json,
    elementCount: inside.size,
    connectionCount: kept.length,
    droppedConnections: dropped,
  };
}

/** True when a parsed JSON value is a group file this app can place. */
export function isGroupFile(json: unknown): json is GroupFileJSON {
  const obj = json as GroupFileJSON | null;
  if (obj?.prelude?.kind !== "group") return false;
  if (!Array.isArray(obj.disciplines) || obj.disciplines.length !== 1) return false;
  const root = obj.disciplines[0];
  if (!root || !CONTAINER_TYPES.has(root.type as string)) return false;
  if (!validateInput(obj).valid) return false;
  try {
    const { data } = convert(obj);
    applyExtraFields(data, obj);
    return true;
  } catch {
    return false;
  }
}

/** Parses group-file text, returning null for anything else. */
export function parseGroupFile(content: string): GroupFileJSON | null {
  try {
    const json = JSON.parse(content);
    return isGroupFile(json) ? json : null;
  } catch {
    return null;
  }
}

/** The name a group file goes by: its one top-level element's. */
export function groupFileName(json: GroupFileJSON): string {
  return json.disciplines[0]?.name ?? "Group";
}

/**
 * Returns the file with its display name and description set.
 *
 * The name is the group element's own, not a field beside it: it is what the
 * tab reads once the group is placed, so a library entry named one thing and
 * placing another would be two names for one object.
 */
export function withGroupMeta(json: GroupFileJSON, name: string, description: string): GroupFileJSON {
  const [root, ...rest] = json.disciplines;
  const trimmed = description.trim();
  return {
    ...json,
    prelude: {
      kind: "group",
      version: GROUP_FILE_VERSION,
      ...(trimmed ? { description: trimmed } : {}),
    },
    disciplines: [{ ...root, name: name.trim() || root.name }, ...rest],
  };
}

/** How many elements a group file holds, the group itself included. */
export function groupFileElementCount(json: GroupFileJSON): number {
  const count = (discs: N2DisciplineInput[]): number =>
    discs.reduce((n, d) => n + 1 + count(d.disciplines ?? []), 0);
  return count(json.disciplines);
}

/** Rewrites one dotted endpoint through an id map, leaving the variable alone. */
function remapEndpoint(path: string, ids: Map<string, string>): string {
  const { elementId, variableName } = parseDottedPath(path);
  return `${ids.get(elementId) ?? elementId}.${variableName}`;
}

/**
 * Renames the elements of a group file so none of them collides with an id the
 * target diagram already uses, rewriting its connections to match.
 *
 * Ids that are free are kept: a group placed in an empty diagram should read
 * the way it read when it was saved, not arrive pre-numbered. Only a genuine
 * collision is renamed, and each rename joins the taken set so two members
 * cannot be renamed onto each other.
 *
 * Template ids are deliberately untouched. They are local to the file and never
 * enter the diagram — `instantiateGroup` relinks members by type name instead.
 */
export function remapGroupIds(json: GroupFileJSON, takenIds: Iterable<string>): GroupFileJSON {
  const taken = new Set(takenIds);
  const ids = new Map<string, string>();

  const assign = (discs: N2DisciplineInput[]) => {
    for (const disc of discs) {
      const next = taken.has(disc.id) ? numberedElementId(disc.name, [...taken]) : disc.id;
      ids.set(disc.id, next);
      taken.add(next);
      assign(disc.disciplines ?? []);
    }
  };
  assign(json.disciplines);

  const rename = (discs: N2DisciplineInput[]): N2DisciplineInput[] =>
    discs.map((disc) => ({
      ...disc,
      id: ids.get(disc.id) ?? disc.id,
      ...((disc as InstanceFields).inactiveConnections && {
        inactiveConnections: (disc as InstanceFields).inactiveConnections!.map(c => ({
          ...c, targetElementId: ids.get(c.targetElementId) ?? c.targetElementId,
        })),
      }),
      ...(disc.disciplines ? { disciplines: rename(disc.disciplines) } : {}),
    }));

  const connections = json.connections?.map((conn) => ({
    source: remapEndpoint(conn.source, ids),
    sink: Array.isArray(conn.sink)
      ? conn.sink.map((s) => remapEndpoint(s, ids))
      : remapEndpoint(conn.sink, ids),
  }));

  return {
    ...json,
    disciplines: rename(json.disciplines),
    ...(connections ? { connections } : {}),
  };
}

/**
 * Builds the element tree a group file describes, ready to splice into `data`.
 *
 * Mutates `data.templates` only: the types the group's members are linked to
 * are brought in by name, so a group using SNOPT lands in a diagram that
 * already knows SNOPT without a second copy of it. The element itself is
 * returned rather than inserted, leaving placement — and the commit — to the
 * caller.
 */
export function instantiateGroup(json: GroupFileJSON, data: N2Data): N2Element | null {
  if (!isGroupFile(json)) return null;

  const taken = walkElements(data.disciplines).map((e) => e.el.id);
  const remapped = remapGroupIds(json, taken);

  const { data: loaded } = convert(remapped);
  applyExtraFields(loaded, remapped);
  const root = loaded.disciplines[0];
  if (!root) return null;

  // The file's template ids mean nothing in the target diagram, so every member
  // is relinked through the diagram's own catalog before the tree is handed on.
  const fileTemplates = new Map(loaded.templates.map((t) => [t.id, t]));
  const linked = new Map<string, string>();
  for (const { el } of [{ el: root }, ...walkElements(root.children)]) {
    if (!el.templateId) continue;
    const source = fileTemplates.get(el.templateId);
    if (!source) {
      el.templateId = undefined;
      pruneElementVersion(el, undefined);
      continue;
    }
    let destination = linked.get(source.id);
    if (!destination) {
      // A different rule set with the same display name could change the
      // interface on the next open, or make required choices impossible.
      const existing = data.templates.find(t => t.name === source.name);
      const conflict = existing && (managesInterface(existing) || managesInterface(source)) &&
        JSON.stringify(serializeTemplate(existing)) !== JSON.stringify({ ...serializeTemplate(source), id: existing.id });
      const name = conflict ? uniqueTemplateName(source.name, data.templates.map(t => t.name)) : source.name;
      destination = linkTemplate(data, copyTemplate(source, source.id, name));
      linked.set(source.id, destination);
    }
    el.templateId = destination;
    // The diagram may already have this type, listing other versions than the
    // group's copy did; a version it does not list falls back to its default.
    pruneElementVersion(el, data.templates.find((t) => t.id === el.templateId));
  }

  return root;
}
