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

// In-memory stand-in for the app-data store behind the desktop bridge.
const fs = new Map<string, string>();
let fileStorage = true;

vi.mock("./desktop", () => ({
  hasFileStorage: () => fileStorage,
  homeDir: async () => "/home/u",
  appDataDir: async () => "/home/u/.prelude",
  join: async (...parts: string[]) => parts.join("/"),
  exists: async (path: string) => fs.has(path) || [...fs.keys()].some((p) => p.startsWith(`${path}/`)),
  mkdir: async () => {},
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
    if (!fs.delete(path)) throw new Error(`ENOENT: ${path}`);
  },
}));

const { writeRecovery, clearRecovery, discardRecovery, listRecoveries, recoverySessionId, RECOVERY_VERSION } =
  await import("./recovery");

const DIR = "/home/u/.prelude/recovery";
const diagram = { disciplines: [{ id: "a", name: "A", type: "explicit" as const }] };

function leftBehind(id: string, savedAt: string, filePath: string | null = null) {
  fs.set(`${DIR}/${id}.json`, JSON.stringify({ version: RECOVERY_VERSION, savedAt, filePath, diagram }));
}

beforeEach(() => {
  fs.clear();
  fileStorage = true;
});

describe("recovery snapshots", () => {
  it("writes this session's snapshot under its own name", async () => {
    await writeRecovery(diagram, "/d/wing.json");
    const saved = JSON.parse(fs.get(`${DIR}/${recoverySessionId()}.json`)!);
    expect(saved).toMatchObject({ version: RECOVERY_VERSION, filePath: "/d/wing.json", diagram });
    expect(Date.parse(saved.savedAt)).not.toBeNaN();
  });

  it("keeps a copy name across sessions without storing a write target", async () => {
    await writeRecovery(diagram, null, "Wing (recovered)");
    fs.set(DIR + "/older.json", fs.get(DIR + "/" + recoverySessionId() + ".json")!);
    expect(await listRecoveries()).toMatchObject([{ filePath: null, suggestedName: "Wing (recovered)" }]);
  });

  it("never offers this session's own snapshot back", async () => {
    await writeRecovery(diagram, null);
    await expect(listRecoveries()).resolves.toEqual([]);
  });

  it("lists snapshots left by earlier sessions, newest first", async () => {
    leftBehind("old", "2026-01-01T00:00:00.000Z", "/d/old.json");
    leftBehind("new", "2026-02-01T00:00:00.000Z");
    const entries = await listRecoveries();
    expect(entries.map((e) => e.id)).toEqual(["new", "old"]);
    expect(entries[1]).toMatchObject({ filePath: "/d/old.json", diagram });
  });

  it("skips files it can't read or didn't write", async () => {
    leftBehind("good", "2026-01-01T00:00:00.000Z");
    fs.set(`${DIR}/corrupt.json`, "{not json");
    fs.set(`${DIR}/wrong.json`, JSON.stringify({ version: 99 }));
    fs.set(`${DIR}/notes.txt`, "hello");
    expect((await listRecoveries()).map((e) => e.id)).toEqual(["good"]);
  });

  it("clears this session's snapshot, and tolerates there being none", async () => {
    await writeRecovery(diagram, null);
    await clearRecovery();
    expect(fs.size).toBe(0);
    await expect(clearRecovery()).resolves.toBeUndefined();
  });

  it("discards an earlier session's snapshot by id, refusing anything path-like", async () => {
    leftBehind("old", "2026-01-01T00:00:00.000Z");
    await discardRecovery("../templates/x");
    expect(fs.size).toBe(1);
    await discardRecovery("old");
    expect(fs.size).toBe(0);
  });

  it("does nothing where the host has no file storage", async () => {
    fileStorage = false;
    await writeRecovery(diagram, null);
    expect(fs.size).toBe(0);
    await expect(listRecoveries()).resolves.toEqual([]);
  });

  it("keeps recovery sessions isolated with getRandomValues-only browser crypto", async () => {
    const getRandomValues = vi.fn(crypto.getRandomValues.bind(crypto));
    vi.stubGlobal("crypto", { getRandomValues });
    try {
      vi.resetModules();
      const firstSession = await import("./recovery");
      await firstSession.writeRecovery(diagram, "/d/first.json");
      vi.resetModules();
      const nextSession = await import("./recovery");
      await nextSession.writeRecovery(diagram, "/d/next.json");
      expect(nextSession.recoverySessionId()).not.toBe(firstSession.recoverySessionId());
      expect(await nextSession.listRecoveries()).toEqual([
        expect.objectContaining({ id: firstSession.recoverySessionId(), filePath: "/d/first.json" }),
      ]);
      await nextSession.clearRecovery();
      expect(fs.has(`${DIR}/${firstSession.recoverySessionId()}.json`)).toBe(true);
      expect(getRandomValues).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
