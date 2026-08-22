// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";
import useBaseUrl from "@docusaurus/useBaseUrl";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import {
  DOWNLOADS,
  PLATFORM_LABELS,
  type PlatformId,
  type ReleaseInfo,
  detectPlatform,
  downloadSize,
  downloadUrl,
  fetchLatestRelease,
  formatSize,
} from "../lib/release";
import styles from "./index.module.css";

interface SiteFields {
  appVersion: string;
  repoOwner: string;
  repoName: string;
}

/**
 * How the diagram draws each element type on the dark canvas. The colours are
 * the hand-tuned dark tints from `src/utils/diagramStyle.ts` — mdo-n2's palette
 * is set for a white sheet, and the app lifts each colour to a legible tint on
 * the dark canvas, so these are what a tile has to match to agree with the
 * screenshot below it. Drivers and solvers are drawn as pills; everything else
 * is a rounded box, which is what tells them apart at a glance.
 */
const TYPE_STYLE = {
  driver: { color: "#d7a6e6", pill: true },
  solver: { color: "#aba6e0", pill: true },
  explicit: { color: "#a9c7e8", pill: false },
  implicit: { color: "#8fb8e6", pill: false },
  datablock: { color: "#e6a092", pill: false },
} as const;

/**
 * Four planes, each a consistent set of depth cues: a nearer tile is larger,
 * drawn with a heavier stroke, opaque, in focus, and casts further — and it
 * overtakes the page as you scroll, while a distant one lags behind it.
 * Getting every cue to agree with the parallax rate is what makes the scatter
 * read as depth rather than as tiles of assorted sizes.
 *
 * The rates are deliberately small. Parallax moves tiles, so a rate large
 * enough to be obvious is a rate large enough to walk a tile into the middle
 * of the headline on the way down the page.
 */
const PLANES = {
  near: { className: "planeNear", depth: -0.08 },
  mid: { className: "planeMid", depth: -0.035 },
  far: { className: "planeFar", depth: 0.05 },
  distant: { className: "planeDistant", depth: 0.09 },
} as const;

interface ScatteredElement {
  name: string;
  type: keyof typeof TYPE_STYLE;
  plane: keyof typeof PLANES;
  /**
   * Left edge, in rem either side of the centre of the page — not a percentage
   * of the window, and not an offset from an edge. A tile grows rightwards
   * from it, so the ones on the right sit at a smaller number the longer their
   * name is, or they run off the edge of the window. The text column is centred
   * and a fixed 62rem wide, so measuring from the middle is the only way a
   * tile keeps the same relationship to the words at every window size. It is
   * also what lets a tile sit *in* the middle: the field is the whole hero,
   * not two margins.
   */
  x: number;
  /** Down from the top of the hero, in rem. */
  y: number;
  tilt: number;
}

/**
 * What turns up on a diagonal, come to rest around the headline: the
 * optimizers the element library ships, the solvers that converge a coupled
 * group, and the disciplines they drive. Naming them is the point — "driver"
 * describes a shape, SNOPT tells you what the shape is for.
 *
 * Nothing is printed over. Every tile is placed clear of the silhouette the
 * copy actually occupies at that height — nothing at all above the headline or
 * below the source link, twenty-six rem either side of the headline itself,
 * twenty-one beside the paragraph, thirteen beside the buttons, nine beside
 * the version line. A tile grows rightwards from its x, so it is the far end
 * that has to clear, not the near one.
 *
 * Placement alone would not be enough, because parallax moves things: the
 * scrim behind the copy occludes anything that drifts in, and the rates are
 * small enough that little does.
 *
 * Plane is decided by where a tile lands and by nothing else — sort by type
 * and the scatter separates into a stream per type, which is the one thing it
 * must not look like.
 */
const SCATTER: ScatteredElement[] = [
  // Above the headline: clear all the way across.
  { name: "COBYLA", type: "driver", plane: "mid", x: -30, y: 3.4, tilt: -4 },
  { name: "Trim", type: "implicit", plane: "far", x: -13, y: 5.2, tilt: 4 },
  { name: "Materials", type: "datablock", plane: "near", x: 6, y: 3.2, tilt: 5 },
  { name: "Range", type: "explicit", plane: "distant", x: 24, y: 5.4, tilt: -3 },
  { name: "Balance", type: "implicit", plane: "mid", x: 34, y: 2.8, tilt: 4 },

  // Beside the headline.
  { name: "SNOPT", type: "driver", plane: "near", x: -41, y: 9, tilt: -5 },
  { name: "Geometry", type: "datablock", plane: "far", x: -36, y: 14.5, tilt: 4 },
  { name: "Acoustics", type: "explicit", plane: "distant", x: -44, y: 16.5, tilt: 5 },
  { name: "IPOPT", type: "driver", plane: "mid", x: 35, y: 8.5, tilt: 4 },
  { name: "Efficiency", type: "explicit", plane: "far", x: 28, y: 13, tilt: -5 },
  { name: "Emissions", type: "explicit", plane: "distant", x: 37, y: 16.8, tilt: 4 },

  // Beside the paragraph, which is narrower.
  { name: "Aerodynamics", type: "explicit", plane: "mid", x: -39, y: 19.5, tilt: 5 },
  { name: "Direct", type: "solver", plane: "far", x: -29, y: 22.5, tilt: -4 },
  { name: "Structures", type: "implicit", plane: "mid", x: 23, y: 19, tilt: 4 },
  { name: "Atmosphere", type: "datablock", plane: "distant", x: 34, y: 22.8, tilt: -3 },

  // The gap above the buttons is open, but only tall enough for a small tile.
  { name: "Krylov", type: "solver", plane: "far", x: -12, y: 24.4, tilt: -4 },
  { name: "NLBGJ", type: "solver", plane: "distant", x: 4, y: 24.5, tilt: 5 },

  // Either side of the buttons.
  { name: "Loads", type: "explicit", plane: "near", x: -38, y: 28.6, tilt: 4 },
  { name: "Newton", type: "solver", plane: "mid", x: -24, y: 27.2, tilt: -5 },
  { name: "Stability", type: "explicit", plane: "mid", x: 15, y: 27.5, tilt: 4 },
  { name: "SLSQP", type: "driver", plane: "near", x: 33, y: 28.8, tilt: 5 },

  // Either side of the version line and the source link, narrower still.
  { name: "UNO", type: "driver", plane: "near", x: -20, y: 31, tilt: -4 },
  { name: "Performance", type: "explicit", plane: "mid", x: 26, y: 31.4, tilt: 4 },

  // Below the source link: clear across again.
  { name: "Weights", type: "explicit", plane: "far", x: -30, y: 36, tilt: 4 },
  { name: "Thermal", type: "implicit", plane: "near", x: -8, y: 35, tilt: -4 },
  { name: "Propulsion", type: "explicit", plane: "mid", x: 14, y: 35.4, tilt: 5 },
];

function ScatteredElements() {
  return (
    <div className={styles.scatter} aria-hidden="true">
      {SCATTER.map((element, index) => {
        const { color, pill } = TYPE_STYLE[element.type];
        const plane = PLANES[element.plane];
        return (
          <span
            key={`${element.name}-${index}`}
            className={styles.track}
            style={
              {
                left: `calc(50% + ${element.x}rem)`,
                top: `${element.y}rem`,
                "--depth": plane.depth,
              } as React.CSSProperties
            }
          >
            <span
              className={`${styles.tile} ${styles[plane.className]}`}
              style={{
                borderColor: color,
                color,
                borderRadius: pill ? "999px" : "10px",
                rotate: `${element.tilt}deg`,
              }}
            >
              {element.name}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function Check({ children }: { children: React.ReactNode }) {
  return (
    <li className={styles.check}>
      <svg viewBox="0 0 16 16" aria-hidden="true" className={styles.checkMark}>
        <path
          d="M3 8.5 L6.4 12 L13 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{children}</span>
    </li>
  );
}

/** A screenshot of the app, in a window of its own. */
function AppWindow({ src, title, alt, wide }: { src: string; title: string; alt: string; wide?: boolean }) {
  return (
    <figure className={wide ? `${styles.window} ${styles.windowWide}` : styles.window}>
      <div className={styles.windowBar}>
        <span className={styles.dots} aria-hidden="true">
          <i /> <i /> <i />
        </span>
        <span className={styles.windowTitle}>{title}</span>
      </div>
      <img className={styles.windowShot} src={useBaseUrl(src)} alt={alt} loading="lazy" />
    </figure>
  );
}

function useLatestRelease(fields: SiteFields): ReleaseInfo {
  const [release, setRelease] = useState<ReleaseInfo>(() => ({
    version: fields.appVersion,
    assets: [],
    pageUrl: `https://github.com/${fields.repoOwner}/${fields.repoName}/releases/latest`,
  }));

  useEffect(() => {
    let cancelled = false;
    fetchLatestRelease(fields.repoOwner, fields.repoName).then((latest) => {
      if (latest && !cancelled) setRelease(latest);
    });
    return () => {
      cancelled = true;
    };
  }, [fields.repoOwner, fields.repoName]);

  return release;
}

export default function Home() {
  const heroRef = useRef<HTMLElement>(null);
  const { siteConfig } = useDocusaurusContext();
  const fields = siteConfig.customFields as unknown as SiteFields;
  const release = useLatestRelease(fields);
  const [platform, setPlatform] = useState<PlatformId | null>(null);

  useEffect(() => setPlatform(detectPlatform()), []);

  /**
   * Publishes the scroll position to the hero, which is all the parallax needs:
   * each plane multiplies it by its own rate. Nothing is attached where the
   * reader has asked for no motion, so `--scroll` stays unset and every tile
   * sits exactly where the scatter puts it.
   */
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const hero = heroRef.current;
    if (!hero) return;
    let frame = 0;
    const write = () => {
      frame = 0;
      hero.style.setProperty("--scroll", `${window.scrollY}px`);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(write);
    };
    write();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Only the build for the machine that is asking. Anyone who needs a
  // different one is served better by the release page, which has every file
  // and every older version, than by a wall of installers they will not use.
  const suggested = platform ? DOWNLOADS[platform] : null;
  const size = suggested ? downloadSize(suggested, release) : null;

  return (
    <Layout
      title="Augmented N2 diagram editor"
      description="Prelude is a desktop editor for augmented N2 diagrams — build a multidisciplinary optimization architecture and export it as a figure."
    >
      <main className={styles.page}>
        <section className={styles.hero} ref={heroRef}>
          <div className={styles.heroGrid} aria-hidden="true" />
          <ScatteredElements />

          <div className={styles.heroCopy}>
            <h1 className={styles.headline}>
              An N2 chart you can
              <br className={styles.headlineBreak} />
              edit, not redraw.
            </h1>
            <p className={styles.lede}>
              Prelude builds the design structure matrix behind a multidisciplinary optimization
              problem — disciplines on the diagonal, couplings off it — and exports it as a figure
              at the size your paper asks for.
            </p>

            <div className={styles.actions}>
              {suggested ? (
                <>
                  <a
                    className={styles.primaryAction}
                    href={downloadUrl(suggested, release, fields.repoOwner, fields.repoName)}
                  >
                    Download for {PLATFORM_LABELS[suggested.platform]}
                  </a>
                  <a className={styles.secondaryAction} href={release.pageUrl}>
                    Other platforms
                    <span aria-hidden="true">↗</span>
                  </a>
                </>
              ) : (
                <a className={styles.primaryAction} href={release.pageUrl}>
                  Download Prelude
                </a>
              )}
            </div>

            <p className={styles.actionMeta}>
              {[
                `Version ${release.version}`,
                suggested?.arch,
                size === null ? null : formatSize(size),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>

            <a
              className={styles.ghostAction}
              href={`https://github.com/${fields.repoOwner}/${fields.repoName}`}
            >
              Read the source (Apache-2.0)
              <span aria-hidden="true"> ↗</span>
            </a>
          </div>

          <div className={styles.heroShot}>
            <AppWindow
              wide
              src="/img/app-connections.png"
              title="aerostructural-wing.json — Prelude"
              alt="Prelude with an aerostructural wing diagram open, connecting the optimizer to the structures discipline"
            />
          </div>
        </section>

        <section className={styles.section}>
          <div className={`${styles.inner} ${styles.split}`}>
            <div className={styles.splitCopy}>
              <p className={styles.eyebrow}>The figure</p>
              <h2 className={styles.sectionTitle}>Sized for the page, not the screen.</h2>
              <p className={styles.sectionLede}>
                Set the frame to the width your journal allows, scale the drawing inside it, and
                fix the label size in points so it matches the body text around it. What sits
                inside the frame is what comes out.
              </p>
              <ul className={styles.checkList}>
                <Check>SVG and PDF, both vector.</Check>
                <Check>Inches, millimetres, or centimetres.</Check>
                <Check>Font size in points, linked to the scale or fixed.</Check>
                <Check>Rendered on white whichever theme you drew in.</Check>
              </ul>
            </div>
            <AppWindow
              src="/img/app-export.png"
              title="Export — 9 × 5.5 in"
              alt="Prelude in export mode, with the diagram centred inside a 9 by 5.5 inch figure frame"
            />
          </div>
        </section>

      </main>
    </Layout>
  );
}
