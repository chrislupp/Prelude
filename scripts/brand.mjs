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

// Regenerates every icon, favicon, launch image, and banner from the two
// masters in assets/brand/: mark.svg (the half note) and type.svg (the
// wordmark, whose p is that note; its lettering is already converted to
// outlines, so no font has to be installed). Edit a master, then run
// `bun run brand`.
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

// The two grounds an icon sits on, and the blue the mark takes on each: the
// interface's plate and accent, dark and light (DESIGN.md). Flat on purpose —
// no gradient, no shadow under the mark.
const GROUND = {
  dark: { fill: "#0e1826", mark: "#70b9ee", hairline: ["#1e2e45", 1] },
  light: { fill: "#ffffff", mark: "#2672af", hairline: ["#09111c", 0.12] },
};

/**
 * Places the mark's bounding box at (x, y) with the given edge length. The
 * mark is drawn in `currentColor`, so the group's `color` is what colours it.
 */
const placeMark = (x, y, size, colour) => {
  const scale = size / markSize;
  return `<g color="${colour}" transform="translate(${x - markX * scale} ${y - markY * scale}) scale(${scale})">${mark}</g>`;
};

// The stem's left edge in mark.svg, read from the master so the two cannot
// drift apart. It is the one vertical in the mark, so it is what gets put on
// a pixel boundary.
const stemLeft = Number(markSource.match(/ d="M([\d.]+) /)?.[1]);
if (!Number.isFinite(stemLeft)) throw new Error("mark.svg: the stem's path must come first and start at its left edge");

// The app-icon tile on a 300-unit square, with the mark at two thirds of it.
// The note's weight is in its head, up and to the left of its bounding box,
// so a box-centred note hangs left and high: it is set right and down of
// centre by TILE_SHIFT. The horizontal shift also lands the stem's left edge
// on a whole pixel at 16 and 32 px, the sizes a favicon is drawn at.
// A rounded tile is edged with a hairline, as a plate is in the app, so a
// white tile holds on a white page and an ink one on a dark Dock. A
// full-bleed tile has no edge of its own to draw.
const TILE = 300;
const TILE_MARK = 200;
const TILE_SHIFT = [10.6, 6];

/**
 * `pixels` says where the tile lands on the output's pixel grid, as
 * `{ origin, perUnit }`: the tile's left edge in pixels, and pixels per tile
 * unit. Given it, the mark moves by under half a pixel so the stem's left edge
 * is sharp at that size instead of being smeared across two columns.
 */
function tile({ dark = false, rounded = true, pixels } = {}) {
  const ground = dark ? GROUND.dark : GROUND.light;
  const inset = (TILE - TILE_MARK) / 2;
  const [stroke, opacity] = ground.hairline;
  let x = inset + TILE_SHIFT[0];
  if (pixels) {
    const edge = pixels.origin + (x + (stemLeft - markX) * (TILE_MARK / markSize)) * pixels.perUnit;
    x += (Math.round(edge) - edge) / pixels.perUnit;
  }
  return [
    `<rect width="${TILE}" height="${TILE}"${rounded ? ' rx="68"' : ""} fill="${ground.fill}"/>`,
    rounded
      ? `<rect x="0.75" y="0.75" width="${TILE - 1.5}" height="${TILE - 1.5}" rx="67.25" fill="none" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="1.5"/>`
      : "",
    placeMark(x, inset + TILE_SHIFT[1], TILE_MARK, ground.mark),
  ].join("\n");
}

// Rounded tile: favicons, the Windows icon, the Settings previews, and the
// canonical icon artwork. Given a size in pixels, it is drawn for that size.
const icon = (options, size) =>
  svg(`0 0 ${TILE} ${TILE}`, tile({ ...options, pixels: size && { origin: 0, perUnit: size / TILE } }));
const iconSvg = icon();
const iconDarkSvg = icon({ dark: true });

// iOS masks the corners itself, so its icons are full-bleed squares.
const iosSvg = svg(`0 0 ${TILE} ${TILE}`, tile({ rounded: false }));
const iosDarkSvg = svg(`0 0 ${TILE} ${TILE}`, tile({ dark: true, rounded: false }));

// macOS icons sit on a 1024 grid: an 824 body inset by 100, with its own
// shadow. A full-bleed tile reads as oversized next to every other Dock icon.
const MAC_GRID = 1024;
const MAC_INSET = 100;
const MAC_BODY = MAC_GRID - 2 * MAC_INSET;
const macIcon = (options, size) => {
  const pixels = size && { origin: (MAC_INSET * size) / MAC_GRID, perUnit: ((MAC_BODY / TILE) * size) / MAC_GRID };
  return svg(
    `0 0 ${MAC_GRID} ${MAC_GRID}`,
    `<defs><filter id="body-shadow" x="-20%" y="-20%" width="140%" height="140%">` +
      `<feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000" flood-opacity="0.3"/></filter></defs>\n` +
      `<g filter="url(#body-shadow)"><g transform="translate(${MAC_INSET} ${MAC_INSET}) scale(${MAC_BODY / TILE})">\n${tile({ ...options, pixels })}\n</g></g>`,
  );
};

// The launch screen fills the display (scaleAspectFill), so the mark is sized
// against the 1366-point artboard and stays centred on every iPad.
const SPLASH = 2732;
const SPLASH_MARK = 400;
const splashSvg = svg(
  `0 0 ${SPLASH} ${SPLASH}`,
  `<rect width="${SPLASH}" height="${SPLASH}" fill="${INK}"/>\n` +
    placeMark((SPLASH - SPLASH_MARK) / 2, (SPLASH - SPLASH_MARK) / 2, SPLASH_MARK, GROUND.dark.mark),
);

// README header and social card: the wordmark alone, centred. There is no
// mark beside it, because its p already is the mark, and no line under it:
// the name is enough.
const BANNER_W = 1760;
const BANNER_H = 480;
const BANNER_TYPE = 760;
const typeScale = BANNER_TYPE / typeWidth;
// The note's stem drops well below the baseline (y = 0 in type.svg), so the
// box's middle is lower than the lettering's and a box-centred wordmark rides
// high. Half the difference goes back, which is a quarter of the drop: the
// lettering sits nearer the centre line and the stem keeps its clearance.
const stemDrop = (typeY + typeHeight) / 4;
const bannerSvg = svg(
  `0 0 ${BANNER_W} ${BANNER_H}`,
  `<rect width="${BANNER_W}" height="${BANNER_H}" fill="${INK}"/>\n` +
    `<g transform="translate(${(BANNER_W - BANNER_TYPE) / 2 - typeX * typeScale} ` +
    `${(BANNER_H - typeHeight * typeScale) / 2 - typeY * typeScale + stemDrop * typeScale}) scale(${typeScale})">${type}</g>`,
);

// The wordmark for paper: the same outlines in the light appearance's ink and
// accent. type.svg itself is drawn for an ink ground.
const typeLightSvg = typeSource
  .replaceAll(GROUND.dark.mark, GROUND.light.mark)
  .replaceAll("#e9eef5", "#0b1626")
  .replace("The wordmark for an ink ground.", "The wordmark for a light ground, generated from assets/brand/type.svg.");
if (typeLightSvg === typeSource) throw new Error("type.svg: expected the ink-ground colours #70b9ee and #e9eef5");

function png(source, size, { height = size, background } = {}) {
  const args = ["-w", String(size), "-h", String(height)];
  // A background colour also drops the alpha channel, which the App Store
  // rejects on an app icon.
  if (background) args.push("-b", background);
  return execFileSync("rsvg-convert", args, { input: source, maxBuffer: 256 * 1024 * 1024 });
}

/** An ICO whose entries are PNG-compressed, as Windows has read since Vista. */
function ico(sizes) {
  const images = sizes.map((size) => png(icon({}, size), size));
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

/** `options` are the tile's; every entry is drawn for its own pixel size. */
function icns(options) {
  const dir = mkdtempSync(join(tmpdir(), "prelude-brand-"));
  const iconset = join(dir, "icon.iconset");
  const out = join(dir, "icon.icns");
  try {
    execFileSync("mkdir", [iconset]);
    for (const size of [16, 32, 128, 256, 512]) {
      writeFileSync(join(iconset, `icon_${size}x${size}.png`), png(macIcon(options, size), size));
      writeFileSync(join(iconset, `icon_${size}x${size}@2x.png`), png(macIcon(options, size * 2), size * 2));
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
// The navbar shows the wordmark in place of a logo beside a typed name: the
// note beside the word "prelude" would say p twice.
write("website/static/img/logo.svg", typeSource);
write("assets/prelude_wordmark.svg", typeSource);
write("assets/prelude_wordmark_light.svg", typeLightSvg);

const banner = png(bannerSvg, BANNER_W, { height: BANNER_H });
write("assets/prelude_logo.png", banner);
write("website/static/img/social-card.png", banner);

// The installed icons are always the light tile. The dark one is what the app
// swaps in when Settings asks for it: in the Dock or taskbar while it runs, and
// on macOS as the bundle's custom icon, which Finder and the Dock keep showing
// after it quits.
write("build/icon.png", png(macIcon({}, 512), 512));
write("build/icon.icns", icns({}));
write("build/icon.ico", ico([16, 24, 32, 48, 64, 128, 256]));
write("build/app-icons/dock-light.png", png(macIcon({}, 512), 512));
write("build/app-icons/dock-dark.png", png(macIcon({ dark: true }, 512), 512));
write("build/app-icons/window-light.png", png(iconSvg, 256));
write("build/app-icons/window-dark.png", png(iconDarkSvg, 256));
write("build/app-icons/installed-dark.icns", icns({ dark: true }));

// The primary set, and the alternate one Settings can switch the Home Screen
// to. Each is one appearance on purpose: a choice of dark should not come
// back light on a light Home Screen.
write(`${IOS_ASSETS}/AppIcon.appiconset/AppIcon-512@2x.png`, png(iosSvg, 1024, { background: "#ffffff" }));
write(`${IOS_ASSETS}/AppIcon-Dark.appiconset/AppIcon-Dark-512@2x.png`, png(iosDarkSvg, 1024, { background: GROUND.dark.fill }));

const splash = png(splashSvg, SPLASH, { background: INK });
for (const name of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) {
  write(`${IOS_SPLASH}/${name}`, splash);
}

console.log("Brand assets regenerated from assets/brand/.");
