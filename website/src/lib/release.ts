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

/**
 * What to offer, and where it lives.
 *
 * Every installer is a GitHub release asset, so the page has two ways to name
 * one: the version the site was built from, which is right the moment the site
 * deploys, and the releases API, which is right the moment it answers. The
 * first renders immediately and works with the network blocked; the second
 * upgrades it in place and adds the file sizes, which only the API knows.
 */

export type PlatformId = "macos" | "windows" | "linux";

export interface DownloadSpec {
  platform: PlatformId;
  /** The architectures this one file covers. */
  arch: string;
  /** Matches the asset in a release, whatever version it carries. */
  match: RegExp;
  /** The asset name for a given version, for the pre-API link. */
  fileName: (version: string) => string;
}

export const PLATFORM_LABELS: Record<PlatformId, string> = {
  macos: "macOS",
  windows: "Windows",
  linux: "Linux",
};

/**
 * One download per platform, because there is only one build per platform.
 * Older versions are a click away on the release page, which is where someone
 * who wants one is already headed.
 */
export const DOWNLOADS: Record<PlatformId, DownloadSpec> = {
  macos: {
    platform: "macos",
    arch: "Apple silicon",
    // Any dmg in the release: the asset name carries the architecture, and
    // matching it here would mean editing the site every time that changes.
    match: /\.dmg$/,
    fileName: (v) => `Prelude-${v}-arm64.dmg`,
  },
  windows: {
    platform: "windows",
    arch: "x64",
    match: /^Prelude-Setup-.*\.exe$/,
    fileName: (v) => `Prelude-Setup-${v}.exe`,
  },
  linux: {
    platform: "linux",
    arch: "x86_64 AppImage",
    match: /\.AppImage$/,
    fileName: (v) => `Prelude-${v}.AppImage`,
  },
};

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface ReleaseInfo {
  version: string;
  /** Empty until the releases API answers; sizes are only known from it. */
  assets: ReleaseAsset[];
  /** Where the whole release lives, for anything not listed on the page. */
  pageUrl: string;
}

interface ApiRelease {
  tag_name: string;
  html_url: string;
  assets: { name: string; browser_download_url: string; size: number }[];
}

export function releaseUrl(owner: string, repo: string, version: string, file: string): string {
  return `https://github.com/${owner}/${repo}/releases/download/${version}/${file}`;
}

/** The link for one download, from the API when it has answered. */
export function downloadUrl(
  spec: DownloadSpec,
  release: ReleaseInfo,
  owner: string,
  repo: string,
): string {
  const asset = release.assets.find((a) => spec.match.test(a.name));
  return asset ? asset.url : releaseUrl(owner, repo, release.version, spec.fileName(release.version));
}

/** The size of one download, or null while it is still unknown. */
export function downloadSize(spec: DownloadSpec, release: ReleaseInfo): number | null {
  return release.assets.find((a) => spec.match.test(a.name))?.size ?? null;
}

export function formatSize(bytes: number | null): string {
  if (bytes === null) return "—";
  const mb = bytes / 1_000_000;
  return mb >= 1000 ? `${(mb / 1000).toFixed(2)} GB` : `${Math.round(mb)} MB`;
}

/** GitHub's latest endpoint excludes prereleases. Keep the site, its
 * fallback links and the API on the same beta tag even with a stable release. */
export function bundledRelease(owner: string, repo: string, version: string): ReleaseInfo {
  return {
    version,
    assets: [],
    pageUrl: `https://github.com/${owner}/${repo}/releases/tag/${version}`,
  };
}

export async function fetchRelease(owner: string, repo: string, version: string): Promise<ReleaseInfo | null> {
  const prerelease = version.includes("-");
  const endpoint = prerelease ? `tags/${version}` : "latest";
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/${endpoint}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as ApiRelease;
    if (typeof data?.tag_name !== "string" || !Array.isArray(data.assets)) return null;
    const tag = data.tag_name.replace(/^v/, "");
    if (prerelease && tag !== version) return null;
    return {
      version: tag,
      pageUrl: data.html_url,
      assets: data.assets.map((a) => ({
        name: a.name,
        url: a.browser_download_url,
        size: a.size,
      })),
    };
  } catch {
    return null;
  }
}

/**
 * Which desktop this is, by the keyboard-and-kernel evidence the browser gives
 * up. `userAgentData` is the modern answer and `platform` the one every browser
 * still has; an unrecognized string means no row is preselected, which is the
 * honest outcome rather than guessing macOS.
 */
export function detectPlatform(): PlatformId | null {
  if (typeof navigator === "undefined") return null;
  const hinted = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
    ?.platform;
  const subject = `${hinted || ""} ${navigator.platform || ""} ${navigator.userAgent || ""}`;
  // Order matters: "Android" contains "Linux", and iPadOS reports "MacIntel"
  // — a touch-capable Mac platform string is an iPad, and offering it a disk
  // image would be worse than offering it nothing.
  if (/android/i.test(subject)) return null;
  if (/iphone|ipad|ipod/i.test(subject)) return null;
  if (/mac/i.test(subject) && navigator.maxTouchPoints > 1) return null;
  if (/win/i.test(subject)) return "windows";
  if (/mac|darwin/i.test(subject)) return "macos";
  if (/linux|x11|cros/i.test(subject)) return "linux";
  return null;
}
