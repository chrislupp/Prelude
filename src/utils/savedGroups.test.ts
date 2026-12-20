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

import { describe, it, expect, beforeEach, vi } from "vitest";

// In-memory stand-in for the ~/.prelude tree behind the desktop bridge.
const fs = new Map<string, string>();
const dirs = new Set<string>();
let fileStorage = true;

vi.mock("./desktop", () => ({
  hasFileStorage: () => fileStorage,
  homeDir: async () => "/home/u",
  // Matches homeDir + the legacy name, so these tests exercise a desktop-shaped
  // host where the store never moved and the migration is a no-op.
  appDataDir: async () => "/home/u/.prelude",
  join: async (...parts: string[]) => parts.join("/"),
  exists: async (path: string) => fs.has(path) || dirs.has(path),
  mkdir: async (path: string) => {
    dirs.add(path);
  },
  readDir: async (path: string) =>
    [...fs.keys()]
      .filter((p) => p.startsWith(`${path}/`))
      .map((p) => ({ name: p.slice(path.length + 1), isDirectory: false })),
  readTextFile: async (path: string) => {
    const content = fs.get(path);
    if (content === undefined) throw new Error(`ENOENT: ${path}`);
    return content;
  },
  writeTextFile: async (path: string, contents: string) => {
    fs.set(path, contents);
  },
  remove: async (path: string) => {
    fs.delete(path);
  },
}));

const {
  loadSavedGroups,
  createSavedGroup,
  updateSavedGroupMeta,
  deleteSavedGroup,
  uniqueGroupName,
  isDuplicateGroupName,
} = await import("./savedGroups");
const { GROUP_FILE_VERSION } = await import("./groupSnapshot");
type GroupFileJSON = import("./groupSnapshot").GroupFileJSON;

const DIR = "/home/u/.prelude/groups";

function groupFile(name = "Aerostructural Loop"): GroupFileJSON {
  return {
    prelude: { kind: "group", version: GROUP_FILE_VERSION },
    disciplines: [
      {
        id: "loop",
        name,
        type: "group",
        disciplines: [
          { id: "aero", name: "Aero", type: "explicit", outputs: ["loads"] },
          { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"] },
        ],
      },
    ],
    connections: [{ source: "aero.loads", sink: "struct.loads" }],
  };
}

describe("savedGroups", () => {
  beforeEach(() => {
    fs.clear();
    dirs.clear();
    fileStorage = true;
  });

  it("reports skipped files without dropping valid saved groups", async () => {
    dirs.add(DIR);
    fs.set(`${DIR}/good.json`, JSON.stringify(groupFile()));
    fs.set(`${DIR}/broken.json`, "{}");
    const issues: string[] = [];
    const loaded = await loadSavedGroups((issue) => issues.push(issue));
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.id).toBe("good");
    expect(issues).toEqual(["Skipped invalid saved group broken.json"]);
  });

  describe("createSavedGroup", () => {
    it("writes the group under a slugged id and reads back its summary", async () => {
      const saved = await createSavedGroup(groupFile(), "Aerostructural Loop", "", []);

      expect(saved.id).toBe("aerostructural_loop");
      expect(saved.name).toBe("Aerostructural Loop");
      expect(saved.elementCount).toBe(3);
      expect(fs.has(`${DIR}/aerostructural_loop.json`)).toBe(true);
    });

    it("takes the name it is given over the one in the file", async () => {
      const saved = await createSavedGroup(groupFile(), "  Coupled Loop  ", "", []);

      expect(saved.id).toBe("coupled_loop");
      expect(saved.name).toBe("Coupled Loop");
      // The group element carries the name, so the placed group reads the same.
      expect(saved.json.disciplines[0].name).toBe("Coupled Loop");
    });

    it("stores a description, and omits the field when there is none", async () => {
      const described = await createSavedGroup(groupFile(), "A", "Aero + struct", []);
      const bare = await createSavedGroup(groupFile(), "B", "   ", []);

      expect(described.description).toBe("Aero + struct");
      expect(described.json.prelude.description).toBe("Aero + struct");
      expect(bare.description).toBe("");
      expect("description" in bare.json.prelude).toBe(false);
    });

    it("never overwrites an existing entry, even under the same name", async () => {
      const first = await createSavedGroup(groupFile(), "Loop", "", []);
      const second = await createSavedGroup(groupFile(), "Loop", "", [first]);

      expect(second.id).toBe("loop_2");
      expect(await loadSavedGroups()).toHaveLength(2);
    });

    it("creates the groups directory on first save", async () => {
      expect(dirs.has(DIR)).toBe(false);

      await createSavedGroup(groupFile(), "Loop", "", []);

      expect(dirs.has(DIR)).toBe(true);
    });
  });

  describe("loadSavedGroups", () => {
    it("is empty before anything is saved", async () => {
      expect(await loadSavedGroups()).toEqual([]);
    });

    it("returns entries in alphabetical order", async () => {
      const a = await createSavedGroup(groupFile(), "Zebra", "", []);
      const b = await createSavedGroup(groupFile(), "Alpha", "", [a]);

      expect((await loadSavedGroups()).map((g) => g.name)).toEqual(["Alpha", "Zebra"]);
      expect(b.name).toBe("Alpha");
    });

    it("skips a file that is not a group rather than failing the whole library", async () => {
      const saved = await createSavedGroup(groupFile(), "Good", "", []);
      fs.set(`${DIR}/broken.json`, "{ not json");
      fs.set(`${DIR}/diagram.json`, JSON.stringify({ disciplines: [{ id: "a", name: "A", type: "explicit" }] }));
      fs.set(`${DIR}/notes.txt`, "ignored");

      const groups = await loadSavedGroups();

      expect(groups.map((g) => g.id)).toEqual([saved.id]);
    });

    it("is empty on a host with no file storage", async () => {
      await createSavedGroup(groupFile(), "Loop", "", []);
      fileStorage = false;

      expect(await loadSavedGroups()).toEqual([]);
    });
  });

  describe("updateSavedGroupMeta", () => {
    it("renames in place instead of leaving the original behind", async () => {
      const saved = await createSavedGroup(groupFile(), "Loop", "", []);

      const renamed = await updateSavedGroupMeta(saved, "Coupled Loop", "now with a note");

      expect(renamed.id).toBe(saved.id);
      expect(renamed.name).toBe("Coupled Loop");
      expect(renamed.description).toBe("now with a note");
      const groups = await loadSavedGroups();
      expect(groups).toHaveLength(1);
      expect(groups[0].name).toBe("Coupled Loop");
    });

    it("keeps the group's contents untouched", async () => {
      const saved = await createSavedGroup(groupFile(), "Loop", "", []);

      const renamed = await updateSavedGroupMeta(saved, "Renamed", "");

      expect(renamed.json.connections).toEqual(saved.json.connections);
      expect(renamed.elementCount).toBe(saved.elementCount);
    });
  });

  describe("deleteSavedGroup", () => {
    it("removes the entry", async () => {
      const saved = await createSavedGroup(groupFile(), "Loop", "", []);

      await deleteSavedGroup(saved.id);

      expect(await loadSavedGroups()).toEqual([]);
    });

    it("is quiet about an entry that is already gone", async () => {
      await expect(deleteSavedGroup("never_existed")).resolves.toBeUndefined();
    });

    it("refuses an id that could escape the library directory", async () => {
      await expect(deleteSavedGroup("../recent")).rejects.toThrow();
    });
  });

  describe("naming helpers", () => {
    it("suggests a free name for a save", async () => {
      const saved = await createSavedGroup(groupFile(), "Loop", "", []);

      expect(uniqueGroupName("Loop", [saved])).toBe("Loop (2)");
      expect(uniqueGroupName("Other", [saved])).toBe("Other");
    });

    it("spots a name another entry already answers to", async () => {
      const saved = await createSavedGroup(groupFile(), "Loop", "", []);

      expect(isDuplicateGroupName("loop", [saved])).toBe(true);
      expect(isDuplicateGroupName("  Loop ", [saved])).toBe(true);
      expect(isDuplicateGroupName("Loop", [saved], saved.id)).toBe(false);
      expect(isDuplicateGroupName("", [saved])).toBe(false);
    });
  });
});
