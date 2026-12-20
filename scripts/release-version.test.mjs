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

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertUnreleasedEntries,
  bumpCore,
  compareVersions,
  marketingVersion,
  nextVersion,
  parseReleaseLabels,
  setMarketingVersion,
  setPackageVersion,
  stampChangelog,
} from "./release-version.mjs";

describe("parseReleaseLabels", () => {
  it("ignores a PR that is not a release", () => {
    expect(parseReleaseLabels([])).toBeNull();
    expect(parseReleaseLabels(["minor", "bug"])).toBeNull();
  });

  it("reads a release and a prerelease", () => {
    expect(parseReleaseLabels(["release", "minor"])).toEqual({ kind: "release", bump: "minor", qualifier: null });
    expect(parseReleaseLabels(["beta", "prerelease", "patch"])).toEqual({
      kind: "prerelease",
      bump: "patch",
      qualifier: "beta",
    });
  });

  it.each([
    [["release", "prerelease", "minor"], /release, prerelease/],
    [["release"], /major, minor, patch/],
    [["release", "minor", "patch"], /major, minor, patch/],
    [["prerelease", "minor"], /alpha, beta, rc/],
    [["prerelease", "minor", "alpha", "rc"], /alpha, beta, rc/],
    [["release", "minor", "rc"], /require the prerelease label/],
  ])("rejects %j", (labels, message) => {
    expect(() => parseReleaseLabels(labels)).toThrow(message);
  });
});

describe("compareVersions", () => {
  it("orders by semantic-version precedence", () => {
    const ordered = ["0.6.0", "0.7.0-alpha.1", "0.7.0-beta.1", "0.7.0-beta.2", "0.7.0-beta.10", "0.7.0-rc.1", "0.7.0", "1.0.0"];
    for (let index = 1; index < ordered.length; index += 1) {
      expect(compareVersions(ordered[index - 1], ordered[index])).toBe(-1);
      expect(compareVersions(ordered[index], ordered[index - 1])).toBe(1);
    }
    expect(compareVersions("0.7.0", "0.7.0")).toBe(0);
  });
});

describe("bumpCore", () => {
  it("bumps a release", () => {
    expect(bumpCore("0.6.0", "major")).toBe("1.0.0");
    expect(bumpCore("0.6.0", "minor")).toBe("0.7.0");
    expect(bumpCore("0.6.0", "patch")).toBe("0.6.1");
  });

  it("finishes a prerelease of the same bump instead of skipping past it", () => {
    expect(bumpCore("0.7.0-beta.2", "minor")).toBe("0.7.0");
    expect(bumpCore("0.7.0-beta.2", "patch")).toBe("0.7.0");
    expect(bumpCore("1.0.0-rc.1", "major")).toBe("1.0.0");
    expect(bumpCore("0.7.1-beta.1", "minor")).toBe("0.8.0");
    expect(bumpCore("0.7.0-beta.1", "major")).toBe("1.0.0");
  });
});

describe("nextVersion", () => {
  const tags = ["0.5.0", "0.6.0"];

  it("is null when the labels are not a release", () => {
    expect(nextVersion({ base: "0.6.0", labels: ["bug"], tags })).toBeNull();
  });

  it("bumps from the version main carries", () => {
    expect(nextVersion({ base: "0.6.0", labels: ["release", "minor"], tags })).toEqual({
      version: "0.7.0",
      prerelease: false,
    });
  });

  it("numbers prereleases after the existing tags", () => {
    expect(nextVersion({ base: "0.6.0", labels: ["prerelease", "minor", "beta"], tags })).toEqual({
      version: "0.7.0-beta.1",
      prerelease: true,
    });
    const withBetas = [...tags, "0.7.0-beta.1", "0.7.0-beta.2", "0.7.0-beta.x"];
    expect(nextVersion({ base: "0.7.0-beta.2", labels: ["prerelease", "minor", "beta"], tags: withBetas }).version).toBe(
      "0.7.0-beta.3",
    );
    expect(nextVersion({ base: "0.7.0-beta.2", labels: ["prerelease", "minor", "rc"], tags: withBetas }).version).toBe(
      "0.7.0-rc.1",
    );
    expect(nextVersion({ base: "0.7.0-beta.2", labels: ["release", "minor"], tags: withBetas }).version).toBe("0.7.0");
  });

  it("refuses a version that would not come after main's", () => {
    expect(() =>
      nextVersion({ base: "0.7.0-rc.1", labels: ["prerelease", "minor", "beta"], tags: ["0.7.0-rc.1"] }),
    ).toThrow(/would not come after/);
  });

  it("refuses a tag that already exists", () => {
    expect(() => nextVersion({ base: "0.6.0", labels: ["release", "minor"], tags: [...tags, "0.7.0"] })).toThrow(
      /already exists/,
    );
  });
});

describe("setPackageVersion", () => {
  it("changes only the version field", () => {
    const text = '{\n  "name": "prelude",\n  "version": "0.6.0",\n  "dependencies": {\n    "x": "1.0.0"\n  }\n}\n';
    expect(setPackageVersion(text, "0.7.0")).toBe(text.replace('"0.6.0"', '"0.7.0"'));
    expect(setPackageVersion(text, "0.6.0")).toBe(text);
  });

  it("handles the real package.json", () => {
    const text = readFileSync("package.json", "utf8");
    expect(JSON.parse(setPackageVersion(text, "9.9.9")).version).toBe("9.9.9");
  });

  it("rejects a version that is not semantic", () => {
    expect(() => setPackageVersion('{"version": "0.6.0"}', "next")).toThrow(/not a semantic version/);
  });
});

describe("setMarketingVersion", () => {
  it("sets every build configuration to the numeric version", () => {
    const text = "A\nMARKETING_VERSION = 0.3.0;\nB\nMARKETING_VERSION = 0.3.0;\n";
    expect(setMarketingVersion(text, "0.7.0-beta.1")).toBe("A\nMARKETING_VERSION = 0.7.0;\nB\nMARKETING_VERSION = 0.7.0;\n");
    expect(marketingVersion("1.2.3-rc.4")).toBe("1.2.3");
  });

  it("finds the setting in the real Xcode project", () => {
    const text = readFileSync("ios/App/App.xcodeproj/project.pbxproj", "utf8");
    expect(setMarketingVersion(text, "9.9.9").match(/MARKETING_VERSION = 9\.9\.9;/g)?.length).toBeGreaterThan(0);
  });
});

describe("changelog", () => {
  const changelog = [
    "# Changelog",
    "",
    "## [Unreleased]",
    "",
    "### Features",
    "",
    "- Something new.",
    "",
    "## [0.6.0] - 2026-08-22",
    "",
    "- Old.",
    "",
    "[Unreleased]: https://github.com/o/r/compare/0.6.0...HEAD",
    "[0.6.0]: https://github.com/o/r/releases/tag/0.6.0",
    "",
  ].join("\n");

  it("requires something under Unreleased", () => {
    expect(() => assertUnreleasedEntries(changelog)).not.toThrow();
    const empty = changelog.replace("### Features\n\n- Something new.\n\n", "");
    expect(() => assertUnreleasedEntries(empty)).toThrow(/nothing under/);
  });

  it("dates the release and opens a new Unreleased section", () => {
    const stamped = stampChangelog(changelog, { version: "0.7.0", date: "2026-12-05", repository: "o/r" });
    expect(stamped).toContain("## [Unreleased]\n\n## [0.7.0] - 2026-12-05\n\n### Features\n\n- Something new.");
    expect(stamped.match(/^\[Unreleased\]: /gm)).toHaveLength(1);
    expect(stamped).toContain("[Unreleased]: https://github.com/o/r/compare/0.7.0...HEAD\n");
    expect(stamped).toContain("[0.7.0]: https://github.com/o/r/releases/tag/0.7.0\n");
    expect(() => stampChangelog(stamped, { version: "0.7.0", date: "2026-12-05", repository: "o/r" })).toThrow();
  });
});
