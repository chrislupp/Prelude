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

import { describe, expect, it } from "vitest";
import {
  classifyUpdateError,
  isUpdateSupported,
  normalizeReleaseNotes,
  parseUpdateSettings,
  sanitizeUpdateSettingsPatch,
} from "./updateLogic";

describe("classifyUpdateError", () => {
  it("treats the private-repo 404 as unavailable, not an error", () => {
    expect(classifyUpdateError({ code: "ERR_UPDATER_LATEST_VERSION_NOT_FOUND" }).status).toBe("unavailable");
  });

  it("treats a wrapped 404 as unavailable when only the stack carries the status", () => {
    // builder-util-runtime's newError() drops statusCode, so this is the shape
    // the app actually sees while the repository is private.
    const error = new Error("Cannot find latest release");
    error.stack = 'Error: HttpError: 404 \n{"error":"Not Found"}\n    at handleResponse';
    expect(classifyUpdateError(error).status).toBe("unavailable");
  });

  it.each([
    ["ERR_UPDATER_NO_PUBLISHED_VERSIONS"],
    ["ERR_UPDATER_CHANNEL_FILE_NOT_FOUND"],
    ["ERR_UPDATER_ZIP_FILE_NOT_FOUND"],
    ["ENOTFOUND"],
    ["ECONNREFUSED"],
    ["ETIMEDOUT"],
  ])("treats %s as unavailable", (code) => {
    expect(classifyUpdateError({ code }).status).toBe("unavailable");
  });

  it.each([403, 404])("treats a raw statusCode %i as unavailable", (statusCode) => {
    expect(classifyUpdateError({ statusCode }).status).toBe("unavailable");
  });

  it("treats an unrecognised failure as a real error", () => {
    expect(classifyUpdateError(new Error("boom")).status).toBe("error");
  });

  it("handles a null error without throwing", () => {
    expect(classifyUpdateError(null).status).toBe("error");
  });

  it("never leaks a stack frame or URL into user-facing copy", () => {
    const error = new Error("failed at https://github.com/chrislupp/Prelude/releases");
    error.stack = "Error: failed\n    at Object.<anonymous> (/Users/someone/secret/path.js:1:1)";
    for (const candidate of [error, { code: "ENOTFOUND" }, { statusCode: 404 }]) {
      const { message } = classifyUpdateError(candidate);
      expect(message).not.toMatch(/\bat\s/);
      expect(message).not.toMatch(/https?:\/\//);
    }
  });
});

describe("normalizeReleaseNotes", () => {
  it("strips script tags and their contents", () => {
    const result = normalizeReleaseNotes("<p>Hi</p><script>alert(1)</script>");
    expect(result).toBe("Hi");
    expect(result).not.toContain("alert");
  });

  it("decodes HTML entities", () => {
    expect(normalizeReleaseNotes("<p>a &amp; b &lt;c&gt; &#39;d&#39;</p>")).toBe("a & b <c> 'd'");
  });

  it("flattens an array of release notes", () => {
    const result = normalizeReleaseNotes([
      { version: "0.3.0", note: "<p>Newer</p>" },
      { version: "0.2.1", note: "<p>Older</p>" },
    ]);
    expect(result).toBe("## 0.3.0\nNewer\n\n## 0.2.1\nOlder");
  });

  it("returns null for missing or empty notes", () => {
    expect(normalizeReleaseNotes(null)).toBeNull();
    expect(normalizeReleaseNotes(undefined)).toBeNull();
    expect(normalizeReleaseNotes("<p></p>")).toBeNull();
  });

  it("truncates very long notes", () => {
    const result = normalizeReleaseNotes("x".repeat(9000));
    expect(result).not.toBeNull();
    expect(result!.length).toBeLessThanOrEqual(4001);
    expect(result!.endsWith("…")).toBe(true);
  });
});

describe("isUpdateSupported", () => {
  it("supports packaged macOS and Windows", () => {
    expect(isUpdateSupported("darwin", true, {})).toBe(true);
    expect(isUpdateSupported("win32", true, {})).toBe(true);
  });

  it("supports Linux only when running from an AppImage", () => {
    expect(isUpdateSupported("linux", true, { APPIMAGE: "/tmp/Prelude.AppImage" })).toBe(true);
  });

  it("does not offer updates to an apt-managed .deb install", () => {
    expect(isUpdateSupported("linux", true, {})).toBe(false);
  });

  it("never runs from an unpackaged build", () => {
    expect(isUpdateSupported("darwin", false, {})).toBe(false);
    expect(isUpdateSupported("win32", false, {})).toBe(false);
    expect(isUpdateSupported("linux", false, { APPIMAGE: "/tmp/Prelude.AppImage" })).toBe(false);
  });
});

describe("parseUpdateSettings", () => {
  it("defaults when the file is missing", () => {
    expect(parseUpdateSettings(null)).toEqual({ autoCheck: true, allowPrerelease: false });
  });

  it("ignores non-boolean values", () => {
    expect(parseUpdateSettings({ updates: { autoCheck: "yes", allowPrerelease: 1 } })).toEqual({
      autoCheck: true,
      allowPrerelease: false,
    });
  });

  it("follows the installed release channel unless the user made a choice", () => {
    expect(parseUpdateSettings(null, "0.9.0-beta.1").allowPrerelease).toBe(true);
    expect(parseUpdateSettings({ updates: { autoCheck: false } }, "0.9.0-rc.1")).toEqual({ autoCheck: false, allowPrerelease: true });
    expect(parseUpdateSettings(null, "0.9.0").allowPrerelease).toBe(false);
    expect(parseUpdateSettings({ updates: { allowPrerelease: false } }, "0.9.0-beta.2").allowPrerelease).toBe(false);
    expect(parseUpdateSettings({ updates: { allowPrerelease: true } }, "0.9.0").allowPrerelease).toBe(true);
  });

  it("reads stored booleans", () => {
    expect(parseUpdateSettings({ updates: { autoCheck: false, allowPrerelease: true } })).toEqual({
      autoCheck: false,
      allowPrerelease: true,
    });
  });

  it("never throws on malformed input", () => {
    for (const input of [undefined, 42, "nope", [], { updates: "no" }]) {
      expect(() => parseUpdateSettings(input)).not.toThrow();
    }
  });
});

describe("sanitizeUpdateSettingsPatch", () => {
  it("keeps only the two known boolean keys", () => {
    expect(sanitizeUpdateSettingsPatch({ autoCheck: false, allowPrerelease: true, channel: "evil", __proto__: {} })).toEqual({
      autoCheck: false,
      allowPrerelease: true,
    });
  });

  it("drops non-boolean values and malformed input", () => {
    expect(sanitizeUpdateSettingsPatch({ autoCheck: "false" })).toEqual({});
    expect(sanitizeUpdateSettingsPatch(null)).toEqual({});
    expect(sanitizeUpdateSettingsPatch("nope")).toEqual({});
  });
});
