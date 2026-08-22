// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
  /** Stable key — also the anchor a row is linked by. */
  id: string;
  platform: PlatformId;
  /** What the file is, in the user's terms. */
  label: string;
  /** The architectures this one file covers. */
  arch: string;
  /** Everything the user should know before clicking. */
  note: string;
  /** Matches the asset in a release, whatever version it carries. */
  match: RegExp;
  /** The asset name for a given version, for the pre-API link. */
  fileName: (version: string) => string;
  /** Only one download per platform is the one the big button offers. */
  primary?: boolean;
}

export const PLATFORM_LABELS: Record<PlatformId, string> = {
  macos: "macOS",
  windows: "Windows",
  linux: "Linux",
};

export const DOWNLOADS: DownloadSpec[] = [
  {
    id: "macos-dmg",
    platform: "macos",
    label: "Disk image",
    arch: "Apple silicon + Intel",
    note: "Universal build, signed and notarized by Apple.",
    match: /^Prelude-.*universal\.dmg$/,
    fileName: (v) => `Prelude-${v}-universal.dmg`,
    primary: true,
  },
  {
    id: "macos-zip",
    platform: "macos",
    label: "Zip archive",
    arch: "Apple silicon + Intel",
    note: "The same app without the disk image. Also the update feed.",
    match: /^Prelude-.*universal-mac\.zip$/,
    fileName: (v) => `Prelude-${v}-universal-mac.zip`,
  },
  {
    id: "windows-nsis",
    platform: "windows",
    label: "Installer",
    arch: "x64",
    note: "Installs for you or for everyone, in a folder you pick. Unsigned, so Windows will ask before running it.",
    match: /^Prelude-Setup-.*\.exe$/,
    fileName: (v) => `Prelude-Setup-${v}.exe`,
    primary: true,
  },
  {
    id: "linux-appimage",
    platform: "linux",
    label: "AppImage",
    arch: "x86_64",
    note: "Runs anywhere once you mark it executable. Updates itself in place.",
    match: /\.AppImage$/,
    fileName: (v) => `Prelude-${v}.AppImage`,
    primary: true,
  },
  {
    id: "linux-deb",
    platform: "linux",
    label: "Debian package",
    arch: "amd64",
    note: "For Debian and Ubuntu. Update by installing the next release.",
    match: /^prelude_.*_amd64\.deb$/,
    fileName: (v) => `prelude_${v}_amd64.deb`,
  },
];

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

/**
 * The latest release, or null if it cannot be read. A rate-limited or blocked
 * request is not an error worth showing: the page already has a working answer
 * from build time, and the only thing lost is the file sizes.
 */
export async function fetchLatestRelease(owner: string, repo: string): Promise<ReleaseInfo | null> {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as ApiRelease;
    if (typeof data?.tag_name !== "string" || !Array.isArray(data.assets)) return null;
    return {
      version: data.tag_name.replace(/^v/, ""),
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
