// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

// Builds a release tag for iOS and uploads it to TestFlight from this Mac.
//
//   bun run testflight            # the newest release tag
//   bun run testflight 0.8.0      # a given tag
//   bun run testflight 0.8.0 --dry-run   # archive and sign, do not upload
//   bun run testflight 0.8.0 --keep      # leave the temporary worktree behind
//
// The tag is checked out into a temporary worktree, so the working copy you
// run this from is never touched. Signing and upload use an App Store Connect
// API key, so no Apple Account has to be signed in to Xcode:
//
//   ~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8
//   ~/.appstoreconnect/prelude.json  {"keyId": "<KEY_ID>", "issuerId": "<ISSUER_ID>"}
//
// ASC_KEY_ID, ASC_ISSUER_ID, and ASC_KEY_PATH override the file. The key needs
// the Admin role: xcodebuild creates the cloud-managed Apple Distribution
// certificate with it the first time.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const TEAM_ID = "9FSCH3LXP9";
const DEVELOPER_DIR = process.env.DEVELOPER_DIR ?? "/Applications/Xcode.app/Contents/Developer";
const REPO = resolve(import.meta.dirname, "..");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const keepWorktree = args.includes("--keep");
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
  return ["-authenticationKeyPath", keyPath, "-authenticationKeyID", keyId, "-authenticationKeyIssuerID", issuerId];
}

function newestReleaseTag() {
  capture("git", ["fetch", "--quiet", "--tags", "origin"]);
  const tags = capture("git", ["tag", "--list", "--sort=-v:refname"]).split("\n");
  const tag = tags.find((name) => /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(name));
  if (!tag) fail("no release tag found.");
  return tag;
}

const auth = apiKey();
const ref = refArg ?? newestReleaseTag();
const commit = capture("git", ["rev-parse", "--verify", `${ref}^{commit}`]);
const version = JSON.parse(capture("git", ["show", `${commit}:package.json`])).version;
// Monotonic along main, and traceable back to the commit. App Store Connect
// refuses a build number it has already seen for the version; Xcode's
// manageAppVersionAndBuildNumber raises it past one when re-uploading.
const buildNumber = capture("git", ["rev-list", "--count", commit]);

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

console.log(`Prelude ${version} (${buildNumber}) from ${ref} at ${commit.slice(0, 7)}`);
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
      `CURRENT_PROJECT_VERSION=${buildNumber}`,
      "archive",
    ],
    { cwd: tree },
  );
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
  console.log(
    dryRun
      ? `\nSigned IPA (not uploaded): ${join(work, "export")}`
      : `\nUploaded Prelude ${version} (${buildNumber}). It appears in TestFlight once App Store Connect finishes processing it.`,
  );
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
