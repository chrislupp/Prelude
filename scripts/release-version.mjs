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

// The release version rules, shared by the workflow that sets a release PR's
// version before it merges (`release-version.yml`) and the one that tags and
// builds it afterwards (`release.yml`). Pure functions over strings, so both
// workflows reach the same answer and the rules can be tested here.

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

export const RELEASE_KINDS = ["release", "prerelease"];
export const BUMPS = ["major", "minor", "patch"];
export const QUALIFIERS = ["alpha", "beta", "rc"];

export class ReleaseError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReleaseError";
  }
}

export function parseVersion(version) {
  const match = SEMVER.exec(String(version ?? "").trim());
  if (!match) {
    throw new ReleaseError(`"${version}" is not a semantic version`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

function compareIdentifiers(a, b) {
  const aNumeric = /^\d+$/.test(a);
  const bNumeric = /^\d+$/.test(b);
  if (aNumeric && bNumeric) return Math.sign(Number(a) - Number(b));
  if (aNumeric) return -1;
  if (bNumeric) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Semantic-version precedence: -1, 0, or 1. */
export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (const key of ["major", "minor", "patch"]) {
    if (a[key] !== b[key]) return Math.sign(a[key] - b[key]);
  }
  // A release outranks every prerelease of the same core.
  if (!a.prerelease.length && !b.prerelease.length) return 0;
  if (!a.prerelease.length) return 1;
  if (!b.prerelease.length) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    if (a.prerelease[index] === undefined) return -1;
    if (b.prerelease[index] === undefined) return 1;
    const order = compareIdentifiers(a.prerelease[index], b.prerelease[index]);
    if (order) return order;
  }
  return 0;
}

function pickOne(labels, choices) {
  const present = choices.filter((choice) => labels.includes(choice));
  if (present.length !== 1) {
    throw new ReleaseError(`Choose exactly one of: ${choices.join(", ")}`);
  }
  return present[0];
}

/**
 * Reads a PR's labels. Returns null for a PR that is not a release at all —
 * neither `release` nor `prerelease` — and throws for a release whose labels
 * do not say exactly what to release.
 */
export function parseReleaseLabels(labels) {
  const names = labels.map((label) => String(label).trim()).filter(Boolean);
  if (!RELEASE_KINDS.some((kind) => names.includes(kind))) return null;

  const kind = pickOne(names, RELEASE_KINDS);
  const bump = pickOne(names, BUMPS);
  let qualifier = null;
  if (kind === "prerelease") {
    qualifier = pickOne(names, QUALIFIERS);
  } else if (QUALIFIERS.some((name) => names.includes(name))) {
    throw new ReleaseError("Pre-release qualifier labels require the prerelease label");
  }
  return { kind, bump, qualifier };
}

/**
 * The version core a bump leads to. Bumping a prerelease finishes it when it
 * is already a prerelease of that bump — 0.7.0-beta.2 with `minor` is 0.7.0,
 * not 0.8.0 — the way `npm version` does.
 */
export function bumpCore(current, bump) {
  const { major, minor, patch, prerelease } = parseVersion(current);
  const pending = prerelease.length > 0;
  switch (bump) {
    case "major":
      return pending && minor === 0 && patch === 0 ? `${major}.0.0` : `${major + 1}.0.0`;
    case "minor":
      return pending && patch === 0 ? `${major}.${minor}.0` : `${major}.${minor + 1}.0`;
    case "patch":
      return pending ? `${major}.${minor}.${patch}` : `${major}.${minor}.${patch + 1}`;
    default:
      throw new ReleaseError(`Unknown bump "${bump}"`);
  }
}

/**
 * The version a release PR publishes, from the version `main` carries before
 * the merge, the PR's labels, and the tags that exist. Null when the labels
 * do not ask for a release.
 */
export function nextVersion({ base, labels, tags = [] }) {
  const release = parseReleaseLabels(labels);
  if (!release) return null;

  const core = bumpCore(base, release.bump);
  let version = core;
  if (release.kind === "prerelease") {
    const prefix = `${core}-${release.qualifier}.`;
    const last = tags
      .filter((tag) => tag.startsWith(prefix) && /^\d+$/.test(tag.slice(prefix.length)))
      .map((tag) => Number(tag.slice(prefix.length)))
      .reduce((max, number) => Math.max(max, number), 0);
    version = `${prefix}${last + 1}`;
  }

  if (tags.includes(version)) {
    throw new ReleaseError(`Release tag ${version} already exists`);
  }
  if (compareVersions(version, base) <= 0) {
    throw new ReleaseError(`${version} would not come after ${base}; check the release labels`);
  }
  return { version, prerelease: release.kind === "prerelease" };
}

/** App Store versions are numbers only: 0.7.0-beta.1 ships as 0.7.0. */
export function marketingVersion(version) {
  const { major, minor, patch } = parseVersion(version);
  return `${major}.${minor}.${patch}`;
}

export function setPackageVersion(packageText, version) {
  parseVersion(version);
  const data = JSON.parse(packageText);
  if (data.version === version) return packageText;
  // Replace the field in place rather than re-serializing, so nothing else in
  // the file moves.
  const pattern = /^(\s*"version"\s*:\s*")[^"]*(")/m;
  if (!pattern.test(packageText)) {
    throw new ReleaseError('package.json has no top-level "version" field');
  }
  const next = packageText.replace(pattern, `$1${version}$2`);
  if (JSON.parse(next).version !== version) {
    throw new ReleaseError("package.json version could not be updated in place");
  }
  return next;
}

export function setMarketingVersion(projectText, version) {
  const marketing = marketingVersion(version);
  const pattern = /(MARKETING_VERSION = )[^;]+;/g;
  if (!pattern.test(projectText)) {
    throw new ReleaseError("The Xcode project has no MARKETING_VERSION setting");
  }
  return projectText.replace(pattern, `$1${marketing};`);
}

function unreleasedBody(changelog) {
  const start = changelog.indexOf("## [Unreleased]");
  if (start < 0) {
    throw new ReleaseError("CHANGELOG.md must contain an Unreleased section");
  }
  const rest = changelog.slice(start + "## [Unreleased]".length);
  const end = rest.search(/^## \[/m);
  return end < 0 ? rest : rest.slice(0, end);
}

/** Throws unless `[Unreleased]` lists at least one change. */
export function assertUnreleasedEntries(changelog) {
  if (!/^\s*- \S/m.test(unreleasedBody(changelog))) {
    throw new ReleaseError("CHANGELOG.md has nothing under [Unreleased] to release");
  }
}

/**
 * Turns `[Unreleased]` into the release's dated section, opens a fresh empty
 * one above it, and points the comparison links at the new tag.
 */
export function stampChangelog(changelog, { version, date, repository }) {
  parseVersion(version);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ReleaseError(`"${date}" is not a YYYY-MM-DD date`);
  }
  if (changelog.includes(`## [${version}]`)) {
    throw new ReleaseError(`CHANGELOG.md already has a section for ${version}`);
  }
  assertUnreleasedEntries(changelog);

  const releaseUrl = `https://github.com/${repository}/releases/tag/${version}`;
  const compareUrl = `https://github.com/${repository}/compare/${version}...HEAD`;
  let next = changelog.replace("## [Unreleased]", `## [Unreleased]\n\n## [${version}] - ${date}`);
  next = next.replace(/^\[Unreleased\]: .*\n?/m, "");
  return `${next.trimEnd()}\n\n[Unreleased]: ${compareUrl}\n[${version}]: ${releaseUrl}\n`;
}
