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

// Builds a release tag for iOS, uploads it to TestFlight from this Mac, and
// hands it to the external beta group.
//
//   bun run testflight                  # the newest release tag, to the "Beta" group
//   bun run testflight 0.8.0            # a given tag
//   bun run testflight 0.8.0 --group=Name   # another external group
//   bun run testflight 0.8.0 --no-beta  # upload only; internal testers still get it
//   bun run testflight 0.8.0 --distribute-only  # no build: hand the newest upload of 0.8.0 to the group
//   bun run testflight 0.8.0 --dry-run  # archive and sign, do not upload
//   bun run testflight 0.8.0 --keep     # leave the temporary worktree behind
//
// The tag is checked out into a temporary worktree, so the working copy you
// run this from is never touched. Signing, upload, and distribution use an App
// Store Connect API key, so no Apple Account has to be signed in to Xcode:
//
//   ~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8
//   ~/.appstoreconnect/prelude.json  {"keyId": "<KEY_ID>", "issuerId": "<ISSUER_ID>"}
//
// ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_PATH override the file. The key needs
// the Admin role: xcodebuild creates the cloud-managed Apple Distribution
// certificate with it the first time.
//
// After the upload it waits for App Store Connect to process the build, sets
// TestFlight's "What to Test" to the release's CHANGELOG.md section, adds the
// build to the external group, and submits it for Beta App Review. Testers on
// the group's public link get it once Apple approves it.

import { spawnSync } from "node:child_process";
import { createSign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const TEAM_ID = "9FSCH3LXP9";
const BUNDLE_ID = "com.clupp.prelude";
const DEVELOPER_DIR = process.env.DEVELOPER_DIR ?? "/Applications/Xcode.app/Contents/Developer";
const REPO = resolve(import.meta.dirname, "..");
// App Store Connect's limit on "What to Test"
const WHATS_NEW_LIMIT = 4000;

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const keepWorktree = args.includes("--keep");
const toBeta = !args.includes("--no-beta");
const distributeOnly = args.includes("--distribute-only");
const group = args.find((arg) => arg.startsWith("--group="))?.slice("--group=".length) || "Beta";
const refArg = args.find((arg) => !arg.startsWith("--"));

function fail(message) {
  console.error(`testflight: ${message}`);
  process.exit(1);
}

function run(command, commandArgs, options = {}) {
  console.log(`\n$ ${command} ${commandArgs.join(" ")}`);
  const result = spawnSync(command, commandArgs, {
    stdio: "inherit",
    env: { ...process.env, DEVELOPER_DIR },
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

function capture(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { encoding: "utf8", cwd: REPO, ...options });
  if (result.status !== 0) fail(`${command} ${commandArgs.join(" ")} failed:\n${result.stderr}`);
  return result.stdout.trim();
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function apiKey() {
  const configPath = join(homedir(), ".appstoreconnect", "prelude.json");
  const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, "utf8")) : {};
  const keyId = process.env.ASC_KEY_ID ?? config.keyId;
  const issuerId = process.env.ASC_ISSUER_ID ?? config.issuerId;
  if (!keyId || !issuerId) {
    fail(`no App Store Connect API key. Write ${configPath} as {"keyId": "…", "issuerId": "…"} or set ASC_KEY_ID and ASC_ISSUER_ID.`);
  }
  const keyPath =
    process.env.ASC_KEY_PATH ?? config.keyPath ?? join(homedir(), ".appstoreconnect", "private_keys", `AuthKey_${keyId}.p8`);
  if (!existsSync(keyPath)) fail(`the API key file ${keyPath} does not exist.`);
  return { keyId, issuerId, keyPath };
}

/** One App Store Connect API request, signed with the key; the parsed body, or throws. */
async function asc(key, method, path, data) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: "ES256", kid: key.keyId, typ: "JWT" })}.${encode({ iss: key.issuerId, iat: now, exp: now + 600, aud: "appstoreconnect-v1" })}`;
  const signature = createSign("SHA256")
    .update(unsigned)
    .sign({ key: readFileSync(key.keyPath, "utf8"), dsaEncoding: "ieee-p1363" })
    .toString("base64url");
  const response = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${unsigned}.${signature}`, "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify({ data }),
  });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`${method} ${path} → ${response.status}: ${text}`);
    error.status = response.status;
    throw error;
  }
  return text ? JSON.parse(text) : null;
}

function newestReleaseTag() {
  capture("git", ["fetch", "--quiet", "--tags", "origin"]);
  const tags = capture("git", ["tag", "--list", "--sort=-v:refname"]).split("\n");
  const tag = tags.find((name) => /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(name));
  if (!tag) fail("no release tag found.");
  return tag;
}

/** The release's CHANGELOG.md section as plain text for TestFlight, within its limit. */
function whatsNew(commit, version) {
  const changelog = capture("git", ["show", `${commit}:CHANGELOG.md`]);
  const start = changelog.indexOf(`## [${version}]`);
  if (start < 0) return `Prelude ${version}`;
  const body = changelog.slice(changelog.indexOf("\n", start) + 1);
  const end = body.search(/^## \[/m);
  const text = (end < 0 ? body : body.slice(0, end))
    .replace(/^### (.*)$/gm, "$1:")
    .replace(/^- /gm, "• ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= WHATS_NEW_LIMIT) return text;
  const cut = text.lastIndexOf("\n", WHATS_NEW_LIMIT - 2);
  return `${text.slice(0, cut > 0 ? cut : WHATS_NEW_LIMIT - 2)}\n…`;
}

/** The build uploaded after `since`, once App Store Connect has processed it. */
async function processedBuild(key, appId, version, since) {
  const deadline = Date.now() + 60 * 60 * 1000;
  process.stdout.write("Waiting for App Store Connect to process the build");
  while (Date.now() < deadline) {
    const { data } = await asc(
      key,
      "GET",
      `/v1/builds?filter[app]=${appId}&filter[preReleaseVersion.version]=${encodeURIComponent(version)}&sort=-uploadedDate&limit=1&fields[builds]=version,processingState,uploadedDate,usesNonExemptEncryption`,
    );
    const build = data[0];
    if (build && Date.parse(build.attributes.uploadedDate) >= since - 60_000) {
      const state = build.attributes.processingState;
      if (state === "VALID") {
        process.stdout.write("\n");
        return build;
      }
      if (state === "FAILED" || state === "INVALID") fail(`\nApp Store Connect marked build ${build.attributes.version} ${state}.`);
    }
    process.stdout.write(".");
    await sleep(30_000);
  }
  fail(`\nthe build was not processed within an hour. Once it is, run: bun run testflight ${version} --distribute-only`);
}

async function distribute(key, commit, version, since) {
  const apps = await asc(key, "GET", `/v1/apps?filter[bundleId]=${BUNDLE_ID}&fields[apps]=bundleId`);
  const appId = apps.data[0]?.id;
  if (!appId) fail(`App Store Connect has no app with bundle ID ${BUNDLE_ID}.`);
  const build = await processedBuild(key, appId, version, since);
  const label = `${version} (${build.attributes.version})`;

  // A tag from before Info.plist declared it still needs the answer, or review refuses the build
  if (build.attributes.usesNonExemptEncryption == null) {
    await asc(key, "PATCH", `/v1/builds/${build.id}`, { type: "builds", id: build.id, attributes: { usesNonExemptEncryption: false } });
  }

  const notes = whatsNew(commit, version);
  const localizations = await asc(key, "GET", `/v1/builds/${build.id}/betaBuildLocalizations`);
  const english = localizations.data.find((entry) => entry.attributes.locale === "en-US");
  if (english) {
    await asc(key, "PATCH", `/v1/betaBuildLocalizations/${english.id}`, { type: "betaBuildLocalizations", id: english.id, attributes: { whatsNew: notes } });
  } else {
    await asc(key, "POST", "/v1/betaBuildLocalizations", {
      type: "betaBuildLocalizations",
      attributes: { locale: "en-US", whatsNew: notes },
      relationships: { build: { data: { type: "builds", id: build.id } } },
    });
  }

  const groups = await asc(key, "GET", `/v1/apps/${appId}/betaGroups?fields[betaGroups]=name,isInternalGroup,publicLink&limit=200`);
  const target = groups.data.find((entry) => entry.attributes.name === group && !entry.attributes.isInternalGroup);
  if (!target) fail(`App Store Connect has no external TestFlight group named "${group}".`);
  await asc(key, "POST", `/v1/betaGroups/${target.id}/relationships/builds`, [{ type: "builds", id: build.id }]);

  // Only a build that has not been submitted yet can be; a re-run leaves one under review alone
  const detail = await asc(key, "GET", `/v1/builds/${build.id}/buildBetaDetail`);
  const external = detail.data.attributes.externalBuildState;
  if (external === "READY_FOR_BETA_SUBMISSION") {
    await asc(key, "POST", "/v1/betaAppReviewSubmissions", {
      type: "betaAppReviewSubmissions",
      relationships: { build: { data: { type: "builds", id: build.id } } },
    });
    console.log(`Prelude ${label} is in "${group}" and submitted for Beta App Review.`);
  } else {
    console.log(`Prelude ${label} is in "${group}"; its external TestFlight state is ${external}.`);
  }
  if (target.attributes.publicLink) console.log(`Public link: ${target.attributes.publicLink}`);
}

const key = apiKey();
const auth = ["-authenticationKeyPath", key.keyPath, "-authenticationKeyID", key.keyId, "-authenticationKeyIssuerID", key.issuerId];
const ref = refArg ?? newestReleaseTag();
const commit = capture("git", ["rev-parse", "--verify", `${ref}^{commit}`]);
const version = JSON.parse(capture("git", ["show", `${commit}:package.json`])).version;
// Monotonic along main, and traceable back to the commit. App Store Connect
// refuses a build number it has already seen for the version; Xcode's
// manageAppVersionAndBuildNumber raises it past one when re-uploading.
const buildNumber = capture("git", ["rev-list", "--count", commit]);

console.log(`Prelude ${version} (${buildNumber}) from ${ref} at ${commit.slice(0, 7)}`);
let uploadedAt = 0;
if (!distributeOnly) {
  const work = mkdtempSync(join(tmpdir(), "prelude-testflight-"));
  const tree = join(work, "tree");
  const archive = join(
    homedir(),
    "Library/Developer/Xcode/Archives",
    new Date().toISOString().slice(0, 10),
    `Prelude ${version} (${buildNumber}).xcarchive`,
  );
  const exportOptions = join(work, "ExportOptions.plist");
  writeFileSync(
    exportOptions,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key><string>app-store-connect</string>
	<key>destination</key><string>${dryRun ? "export" : "upload"}</string>
	<key>teamID</key><string>${TEAM_ID}</string>
	<key>signingStyle</key><string>automatic</string>
	<key>uploadSymbols</key><true/>
	<key>manageAppVersionAndBuildNumber</key><true/>
</dict>
</plist>
`,
  );

  try {
    run("git", ["worktree", "add", "--detach", tree, commit], { cwd: REPO });
    run("bun", ["install", "--frozen-lockfile"], { cwd: tree });
    run("bun", ["run", "sync:ios"], { cwd: tree });
    run(
      "xcodebuild",
      [
        "-project", "ios/App/App.xcodeproj",
        "-scheme", "App",
        "-configuration", "Release",
        "-destination", "generic/platform=iOS",
        "-archivePath", archive,
        "-derivedDataPath", join(work, "DerivedData"),
        "-allowProvisioningUpdates",
        ...auth,
        "TARGETED_DEVICE_FAMILY=2", // Older tags also contain the phone target.
        `CURRENT_PROJECT_VERSION=${buildNumber}`,
        "archive",
      ],
      { cwd: tree },
    );
    uploadedAt = Date.now();
    run(
      "xcodebuild",
      [
        "-exportArchive",
        "-archivePath", archive,
        "-exportOptionsPlist", exportOptions,
        "-exportPath", join(work, "export"),
        "-allowProvisioningUpdates",
        ...auth,
      ],
      { cwd: tree },
    );
    console.log(dryRun ? `\nSigned IPA (not uploaded): ${join(work, "export")}` : `\nUploaded Prelude ${version}.`);
  } catch (error) {
    console.error(`\ntestflight: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (keepWorktree) {
      console.log(`Worktree kept at ${tree}`);
    } else {
      spawnSync("git", ["worktree", "remove", "--force", tree], { cwd: REPO, stdio: "inherit" });
      // A dry run's only product is the signed IPA in export/.
      if (dryRun) rmSync(join(work, "DerivedData"), { recursive: true, force: true });
      else rmSync(work, { recursive: true, force: true });
    }
    console.log(`Archive: ${archive}`);
  }
}

if (!process.exitCode && !dryRun && toBeta) {
  try {
    await distribute(key, commit, version, distributeOnly ? 0 : uploadedAt);
  } catch (error) {
    console.error(`\ntestflight: the build is uploaded, but handing it to "${group}" failed: ${error.message}`);
    process.exitCode = 1;
  }
}
