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

// In-memory stand-in for the store behind the desktop bridge. Directories are
// tracked separately from files so readDir can report which is which, which is
// what the migration's recursion depends on.
const files = new Map<string, string>();
const dirs = new Set<string>();

let homeDirValue = "";
let appDataDirValue = "Prelude";

const norm = (...parts: string[]) => parts.filter((part) => part !== "").join("/");

vi.mock("./desktop", () => ({
  homeDir: async () => homeDirValue,
  appDataDir: async () => appDataDirValue,
  join: async (...parts: string[]) => norm(...parts),
  exists: async (path: string) => files.has(path) || dirs.has(path),
  mkdir: async (path: string) => {
    dirs.add(path);
  },
  readDir: async (path: string) => {
    const seen = new Set<string>();
    const entries: { name: string; isDirectory: boolean }[] = [];
    for (const key of [...files.keys(), ...dirs]) {
      if (!key.startsWith(`${path}/`)) continue;
      const name = key.slice(path.length + 1).split("/")[0];
      if (seen.has(name)) continue;
      seen.add(name);
      entries.push({ name, isDirectory: dirs.has(`${path}/${name}`) });
    }
    return entries;
  },
  readTextFile: async (path: string) => {
    const content = files.get(path);
    if (content === undefined) throw new Error(`ENOENT: ${path}`);
    return content;
  },
  writeTextFile: async (path: string, contents: string) => {
    files.set(path, contents);
  },
  remove: async (path: string) => {
    files.delete(path);
    dirs.delete(path);
    for (const key of [...files.keys()]) if (key.startsWith(`${path}/`)) files.delete(key);
    for (const key of [...dirs]) if (key.startsWith(`${path}/`)) dirs.delete(key);
  },
}));

const { appDataPath, resetAppDataMigration } = await import("./appData");

/** Writes a file and every directory leading to it. */
function seed(path: string, contents: string) {
  files.set(path, contents);
  const parts = path.split("/");
  for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
}

beforeEach(() => {
  files.clear();
  dirs.clear();
  homeDirValue = "";
  appDataDirValue = "Prelude";
  resetAppDataMigration();
});

describe("appDataPath", () => {
  it("resolves inside the host's own app-data directory", async () => {
    expect(await appDataPath("templates")).toBe("Prelude/templates");
    expect(await appDataPath("templates", "a.json")).toBe("Prelude/templates/a.json");
    expect(await appDataPath()).toBe("Prelude");
  });
});

describe("migrating a store left at the legacy dotted location", () => {
  it("carries the whole tree across and clears the old location", async () => {
    seed(".prelude/templates/solver.json", '{"name":"Solver"}');
    seed(".prelude/styles/ink.json", '{"name":"Ink"}');
    seed(".prelude/recent.json", '["a.json"]');

    await appDataPath("templates");

    expect(files.get("Prelude/templates/solver.json")).toBe('{"name":"Solver"}');
    expect(files.get("Prelude/styles/ink.json")).toBe('{"name":"Ink"}');
    expect(files.get("Prelude/recent.json")).toBe('["a.json"]');
    expect([...files.keys()].filter((p) => p.startsWith(".prelude"))).toEqual([]);
    expect(dirs.has(".prelude")).toBe(false);
  });

  it("leaves a desktop store where it is, since the dotted name is still correct", async () => {
    homeDirValue = "/home/u";
    appDataDirValue = "/home/u/.prelude";
    seed("/home/u/.prelude/templates/solver.json", '{"name":"Solver"}');

    expect(await appDataPath("templates")).toBe("/home/u/.prelude/templates");
    expect(files.get("/home/u/.prelude/templates/solver.json")).toBe('{"name":"Solver"}');
  });

  it("does not overwrite an entry already at the destination", async () => {
    seed(".prelude/templates/solver.json", '{"name":"Stale"}');
    seed("Prelude/templates/solver.json", '{"name":"Current"}');

    await appDataPath("templates");

    expect(files.get("Prelude/templates/solver.json")).toBe('{"name":"Current"}');
    expect(files.has(".prelude/templates/solver.json")).toBe(false);
  });

  it("does nothing when there is no legacy store", async () => {
    seed("Prelude/templates/solver.json", '{"name":"Solver"}');

    await appDataPath("templates");

    expect([...files.keys()]).toEqual(["Prelude/templates/solver.json"]);
  });

  it("runs once, however many paths are resolved", async () => {
    seed(".prelude/templates/solver.json", '{"name":"Solver"}');

    await Promise.all([appDataPath("templates"), appDataPath("styles"), appDataPath("recent.json")]);
    // A second migration would find the legacy tree gone; a concurrent one could
    // copy a half-written file. Both show up as the destination being wrong.
    expect(files.get("Prelude/templates/solver.json")).toBe('{"name":"Solver"}');
  });

  it("still resolves the path when the migration fails", async () => {
    seed(".prelude/templates/solver.json", '{"name":"Solver"}');
    // A directory that reports as existing but cannot be listed — a store the
    // host refuses to read. The new location is unaffected and must stay usable.
    dirs.add(".prelude/locked");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const readDirSpy = vi.spyOn(await import("./desktop"), "readDir").mockRejectedValue(new Error("EACCES"));

    expect(await appDataPath("templates")).toBe("Prelude/templates");
    expect(warn).toHaveBeenCalled();

    readDirSpy.mockRestore();
    warn.mockRestore();
  });
});
