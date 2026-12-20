#!/usr/bin/env node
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

// Release version steps for the workflows, run from the repository root with
// plain Node — no install needed. The rules themselves are in
// `scripts/release-version.mjs`.
//
//   node scripts/release.mjs version-at <git-ref>
//   node scripts/release.mjs next --base <version> --labels <a,b,c>
//   node scripts/release.mjs apply <version>
//   node scripts/release.mjs check-changelog
//   node scripts/release.mjs stamp <version> <YYYY-MM-DD> <owner/repo>
//
// `next` prints `version=` and `prerelease=` lines for $GITHUB_OUTPUT;
// `version=` is empty when the labels do not ask for a release. Failures are
// printed as workflow error annotations and exit non-zero.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import {
  ReleaseError,
  assertUnreleasedEntries,
  nextVersion,
  parseVersion,
  setMarketingVersion,
  setPackageVersion,
  stampChangelog,
} from "./release-version.mjs";

const PACKAGE = "package.json";
const CHANGELOG = "CHANGELOG.md";
const XCODE_PROJECT = "ios/App/App.xcodeproj/project.pbxproj";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function option(args, name) {
  const index = args.indexOf(name);
  if (index < 0 || index + 1 >= args.length) {
    throw new ReleaseError(`Missing ${name}`);
  }
  return args[index + 1];
}

function rewrite(path, transform) {
  const before = readFileSync(path, "utf8");
  const after = transform(before);
  if (after !== before) writeFileSync(path, after);
  return after !== before;
}

const commands = {
  "version-at"([ref]) {
    if (!ref) throw new ReleaseError("Usage: version-at <git-ref>");
    const { version } = JSON.parse(git("show", `${ref}:${PACKAGE}`));
    parseVersion(version);
    console.log(version);
  },

  next(args) {
    const base = option(args, "--base");
    const labels = option(args, "--labels").split(",");
    const tags = git("tag", "--list").split("\n").filter(Boolean);
    const result = nextVersion({ base, labels, tags });
    console.log(`version=${result ? result.version : ""}`);
    console.log(`prerelease=${result ? result.prerelease : false}`);
  },

  apply([version]) {
    if (!version) throw new ReleaseError("Usage: apply <version>");
    const changed = [
      rewrite(PACKAGE, (text) => setPackageVersion(text, version)),
      rewrite(XCODE_PROJECT, (text) => setMarketingVersion(text, version)),
    ];
    console.log(changed.some(Boolean) ? `Set version ${version}` : `Already at ${version}`);
  },

  "check-changelog"() {
    assertUnreleasedEntries(readFileSync(CHANGELOG, "utf8"));
    console.log("CHANGELOG.md has unreleased changes");
  },

  stamp([version, date, repository]) {
    if (!version || !date || !repository) {
      throw new ReleaseError("Usage: stamp <version> <YYYY-MM-DD> <owner/repo>");
    }
    rewrite(CHANGELOG, (text) => stampChangelog(text, { version, date, repository }));
    console.log(`CHANGELOG.md released as ${version} on ${date}`);
  },
};

const [command, ...args] = process.argv.slice(2);
try {
  if (!commands[command]) {
    throw new ReleaseError(`Unknown command "${command ?? ""}"; expected one of ${Object.keys(commands).join(", ")}`);
  }
  commands[command](args);
} catch (error) {
  const message = error instanceof ReleaseError ? error.message : String(error?.stack ?? error);
  console.error(`::error::${message}`);
  process.exit(1);
}
