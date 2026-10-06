// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

// Regenerates every icon, favicon, launch image, and banner from the two
// masters in assets/brand/: mark.svg (the nested corners) and type.svg (the
// wordmark lettering, already converted to outlines so no font has to be
// installed). Edit a master, then run `bun run brand`.
//
// Needs rsvg-convert (`brew install librsvg`) and macOS's iconutil.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const write = (path, data) => writeFileSync(join(root, path), data);

const markSource = read("assets/brand/mark.svg");
const typeSource = read("assets/brand/type.svg");

const inner = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const viewBox = (svg) => svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
const svg = (box, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">\n${body}\n</svg>\n`;

const mark = inner(markSource);
const type = inner(typeSource);
const [markX, markY, markSize] = viewBox(markSource);
const [typeX, typeY, typeWidth, typeHeight] = viewBox(typeSource);

// The graphite the app and its web view paint before first render; see
// `ios.backgroundColor` in capacitor.config.ts.
const INK = "#0b0e14";

const gradient = (id, from, to) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">` +
  `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;

const MARK_SHADOW =
  `<filter id="mark-shadow" x="-30%" y="-30%" width="160%" height="160%">` +
  `<feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#0b1724" flood-opacity="0.2"/></filter>`;

/** Places the mark's bounding box at (x, y) with the given edge length. */
const placeMark = (x, y, size, attributes = "") => {
  const scale = size / markSize;
  return `<g transform="translate(${x - markX * scale} ${y - markY * scale}) scale(${scale})"${attributes}>${mark}</g>`;
};

// The app-icon tile on a 300-unit square, as in the "Primary" and "Dark"
// variants. The mark is centred on its bounding box at 70% of the tile: the
// artwork's own placement pushed it down and right to offset its heavy
// top-left corner, and overshot, leaving it visibly low and crowding the edges.
// Only the light tile lifts the mark with a shadow.
const TILE = 300;
const TILE_MARK = 210;
function tile({ dark = false, rounded = true } = {}) {
  const bg = dark ? gradient("tile-bg", "#13263a", "#07111d") : gradient("tile-bg", "#ffffff", "#eef3f8");
  const inset = (TILE - TILE_MARK) / 2;
  return [
    `<defs>${bg}${dark ? "" : MARK_SHADOW}</defs>`,
    `<rect width="${TILE}" height="${TILE}"${rounded ? ' rx="68"' : ""} fill="url(#tile-bg)"/>`,
    placeMark(inset, inset, TILE_MARK, dark ? "" : ' filter="url(#mark-shadow)"'),
  ].join("\n");
}

// Rounded tile: favicons, the Windows icon, the Settings previews, and the
// canonical icon artwork.
const iconSvg = svg(`0 0 ${TILE} ${TILE}`, tile());
const iconDarkSvg = svg(`0 0 ${TILE} ${TILE}`, tile({ dark: true }));

// iOS masks the corners itself, so its icons are full-bleed squares.
const iosSvg = svg(`0 0 ${TILE} ${TILE}`, tile({ rounded: false }));
const iosDarkSvg = svg(`0 0 ${TILE} ${TILE}`, tile({ dark: true, rounded: false }));

// macOS icons sit on a 1024 grid: an 824 body inset by 100, with its own
// shadow. A full-bleed tile reads as oversized next to every other Dock icon.
const macIcon = (options) =>
  svg(
    "0 0 1024 1024",
    `<defs><filter id="body-shadow" x="-20%" y="-20%" width="140%" height="140%">` +
      `<feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity="0.3"/></filter></defs>\n` +
      `<g filter="url(#body-shadow)"><g transform="translate(100 100) scale(${824 / TILE})">\n${tile(options)}\n</g></g>`,
  );
const macSvg = macIcon();
const macDarkSvg = macIcon({ dark: true });

// The launch screen fills the display (scaleAspectFill), so the mark is sized
// against the 1366-point artboard and stays centred on every iPad.
const SPLASH = 2732;
const SPLASH_MARK = 400;
const splashSvg = svg(
  `0 0 ${SPLASH} ${SPLASH}`,
  `<rect width="${SPLASH}" height="${SPLASH}" fill="${INK}"/>\n` +
    placeMark((SPLASH - SPLASH_MARK) / 2, (SPLASH - SPLASH_MARK) / 2, SPLASH_MARK),
);

// README header and social card: mark and wordmark, centred as one lockup.
const BANNER_W = 1760;
const BANNER_H = 480;
const BANNER_MARK = 196;
const BANNER_GAP = 64;
const lockupX = (BANNER_W - (BANNER_MARK + BANNER_GAP + typeWidth)) / 2;
const typeLeft = lockupX + BANNER_MARK + BANNER_GAP;
const bannerSvg = svg(
  `0 0 ${BANNER_W} ${BANNER_H}`,
  `<rect width="${BANNER_W}" height="${BANNER_H}" fill="${INK}"/>\n` +
    placeMark(lockupX, (BANNER_H - BANNER_MARK) / 2, BANNER_MARK) +
    `\n<g transform="translate(${typeLeft - typeX} ${(BANNER_H - typeHeight) / 2 - typeY})">${type}</g>`,
);

function png(source, size, { height = size, background } = {}) {
  const args = ["-w", String(size), "-h", String(height)];
  // A background colour also drops the alpha channel, which the App Store
  // rejects on an app icon.
  if (background) args.push("-b", background);
  return execFileSync("rsvg-convert", args, { input: source, maxBuffer: 256 * 1024 * 1024 });
}

/** An ICO whose entries are PNG-compressed, as Windows has read since Vista. */
function ico(sizes) {
  const images = sizes.map((size) => png(iconSvg, size));
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((image, i) => {
    const entry = 6 + 16 * i;
    const edge = sizes[i] >= 256 ? 0 : sizes[i];
    header.writeUInt8(edge, entry);
    header.writeUInt8(edge, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

function icns(source) {
  const dir = mkdtempSync(join(tmpdir(), "prelude-brand-"));
  const iconset = join(dir, "icon.iconset");
  const out = join(dir, "icon.icns");
  try {
    execFileSync("mkdir", [iconset]);
    for (const size of [16, 32, 128, 256, 512]) {
      writeFileSync(join(iconset, `icon_${size}x${size}.png`), png(source, size));
      writeFileSync(join(iconset, `icon_${size}x${size}@2x.png`), png(source, size * 2));
    }
    execFileSync("iconutil", ["-c", "icns", iconset, "-o", out]);
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const IOS_ASSETS = "ios/App/App/Assets.xcassets";
const IOS_SPLASH = `${IOS_ASSETS}/Splash.imageset`;

write("assets/prelude_icon.svg", iconSvg);
write("public/prelude_logo.svg", iconSvg);
write("src/assets/prelude_logo.svg", markSource);
write("src/assets/app-icon-light.svg", iconSvg);
write("src/assets/app-icon-dark.svg", iconDarkSvg);
write("website/static/img/favicon.svg", iconSvg);
write("website/static/img/logo.svg", markSource);

const banner = png(bannerSvg, BANNER_W, { height: BANNER_H });
write("assets/prelude_logo.png", banner);
write("website/static/img/social-card.png", banner);

// The installed icons are always the light tile. The dark one is what the app
// swaps in when Settings asks for it: in the Dock or taskbar while it runs, and
// on macOS as the bundle's custom icon, which Finder and the Dock keep showing
// after it quits.
write("build/icon.png", png(macSvg, 512));
write("build/icon.icns", icns(macSvg));
write("build/icon.ico", ico([16, 24, 32, 48, 64, 128, 256]));
write("build/app-icons/dock-light.png", png(macSvg, 512));
write("build/app-icons/dock-dark.png", png(macDarkSvg, 512));
write("build/app-icons/window-light.png", png(iconSvg, 256));
write("build/app-icons/window-dark.png", png(iconDarkSvg, 256));
write("build/app-icons/installed-dark.icns", icns(macDarkSvg));

// The primary set, and the alternate one Settings can switch the Home Screen
// to. Each is one appearance on purpose: a choice of dark should not come
// back light on a light Home Screen.
write(`${IOS_ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png`, png(iosSvg, 1024, { background: "#ffffff" }));
write(`${IOS_ASSETS}/AppIcon-Dark.appiconset/AppIcon-Dark-512@2x.png`, png(iosDarkSvg, 1024, { background: "#07111d" }));

const splash = png(splashSvg, SPLASH, { background: INK });
for (const name of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) {
  write(`${IOS_SPLASH}/${name}`, splash);
}

console.log("Brand assets regenerated from assets/brand/.");
