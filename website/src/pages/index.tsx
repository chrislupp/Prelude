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
  /**
   * Distance from the hero's top edge in rem, or from its bottom edge when
   * `fromBottom` is set. The tiles placed around the copy measure from the top,
   * because that is what the copy measures from; the ones filling the rest of
   * the hero measure from the bottom, so they stay gathered at the end of it
   * however tall the window makes it.
   */
  y: number;
  fromBottom?: true;
  tilt: number;
}

/**
 * What turns up on a diagonal, tumbling around the headline: the optimizers the
 * element library ships, the solvers that converge a coupled group, and the
 * disciplines they drive. Naming them is the point — "driver" describes a
 * shape, SNOPT tells you what the shape is for.
 *
 * Tiles are free to drift behind the copy, because the copy is a pane of glass
 * that defocuses whatever passes under it. What they are not free to do is
 * land there at rest: a tile placed under a word would read as a mistake even
 * blurred, so every one of these starts clear of the copy and only crosses it
 * on the way past.
 *
 * The tilts are the point of the composition. Something that has tumbled to a
 * stop lies at whatever angle it stopped at, so these run from three degrees
 * to thirty-five, both ways, with no two neighbours agreeing.
 *
 * Plane is decided by where a tile lands and by nothing else — sort by type
 * and the scatter separates into a stream per type, which is the one thing it
 * must not look like.
 */
const SCATTER: ScatteredElement[] = [
  // Above the headline.
  { name: "COBYLA", type: "driver", plane: "mid", x: -30, y: 3.2, tilt: -24 },
  { name: "Trim", type: "implicit", plane: "far", x: -13, y: 4.2, tilt: 17 },
  { name: "Materials", type: "datablock", plane: "near", x: 5, y: 1.9, tilt: -8 },
  { name: "Range", type: "explicit", plane: "distant", x: 24, y: 5.6, tilt: 31 },
  { name: "Balance", type: "implicit", plane: "mid", x: 34, y: 2.6, tilt: -14 },

  // Beside the headline.
  { name: "SNOPT", type: "driver", plane: "near", x: -41, y: 9, tilt: 22 },
  { name: "Geometry", type: "datablock", plane: "far", x: -35, y: 15, tilt: -33 },
  { name: "Acoustics", type: "explicit", plane: "distant", x: -45, y: 17, tilt: 6 },
  { name: "IPOPT", type: "driver", plane: "mid", x: 35, y: 8.5, tilt: 19 },
  { name: "Efficiency", type: "explicit", plane: "far", x: 28, y: 13.5, tilt: -27 },
  { name: "Emissions", type: "explicit", plane: "distant", x: 38, y: 17.2, tilt: 11 },

  // Beside the paragraph.
  { name: "Aerodynamics", type: "explicit", plane: "mid", x: -39, y: 19.5, tilt: -5 },
  { name: "Direct", type: "solver", plane: "far", x: -28, y: 22.8, tilt: 15 },
  { name: "Structures", type: "implicit", plane: "mid", x: 23, y: 19, tilt: -31 },
  { name: "Atmosphere", type: "datablock", plane: "distant", x: 34, y: 23, tilt: 9 },

  // The gap above the buttons, and either side of them.
  { name: "Krylov", type: "solver", plane: "far", x: -31, y: 24.2, tilt: 24 },
  { name: "NLBGJ", type: "solver", plane: "distant", x: 21, y: 24.4, tilt: -19 },
  { name: "Loads", type: "explicit", plane: "near", x: -38, y: 28.4, tilt: -12 },
  { name: "Broyden", type: "solver", plane: "mid", x: -24, y: 26.8, tilt: 35 },
  { name: "Stability", type: "explicit", plane: "mid", x: 15, y: 27.4, tilt: -21 },
  { name: "SLSQP", type: "driver", plane: "near", x: 33, y: 28.6, tilt: 3 },

  // Either side of the version line and the source link.
  { name: "UNO", type: "driver", plane: "near", x: -20, y: 31, tilt: -17 },
  { name: "Performance", type: "explicit", plane: "mid", x: 26, y: 31.6, tilt: 13 },
  { name: "Newton", type: "solver", plane: "distant", x: -32, y: 33, tilt: -29 },

  // Below the source link.
  { name: "Weights", type: "explicit", plane: "far", x: -31, y: 37.6, tilt: 20 },
  { name: "Thermal", type: "implicit", plane: "near", x: -9, y: 37.4, tilt: -7 },
  { name: "Propulsion", type: "explicit", plane: "mid", x: 13, y: 37.8, tilt: 32 },
  { name: "NLBGS", type: "solver", plane: "far", x: 29, y: 38.2, tilt: -15 },

  // The rest of the hero, which the copy never reaches: tiles cross the middle
  // freely here, and this is where the parallax has room to be seen.
  { name: "Newton", type: "solver", plane: "near", x: -36, y: 34, fromBottom: true, tilt: 18 },
  { name: "Emissions", type: "explicit", plane: "mid", x: -14, y: 32, fromBottom: true, tilt: -26 },
  { name: "SNOPT", type: "driver", plane: "far", x: 12, y: 30.5, fromBottom: true, tilt: 9 },
  { name: "Structures", type: "implicit", plane: "mid", x: 30, y: 28.5, fromBottom: true, tilt: -13 },
  { name: "Krylov", type: "solver", plane: "distant", x: -26, y: 27, fromBottom: true, tilt: 30 },
  { name: "Materials", type: "datablock", plane: "mid", x: 3, y: 25, fromBottom: true, tilt: -21 },
  { name: "Balance", type: "implicit", plane: "far", x: 22, y: 23.5, fromBottom: true, tilt: 16 },
  { name: "Aerodynamics", type: "explicit", plane: "near", x: -40, y: 22, fromBottom: true, tilt: -9 },
  { name: "DOE", type: "driver", plane: "mid", x: -8, y: 20, fromBottom: true, tilt: 27 },
  { name: "Trim", type: "implicit", plane: "distant", x: 16, y: 18.5, fromBottom: true, tilt: -18 },
  { name: "Geometry", type: "datablock", plane: "far", x: -30, y: 17, fromBottom: true, tilt: 12 },
  { name: "Performance", type: "explicit", plane: "mid", x: 26, y: 15, fromBottom: true, tilt: -24 },
  { name: "IPOPT", type: "driver", plane: "near", x: -18, y: 13.5, fromBottom: true, tilt: 21 },
  { name: "Direct", type: "solver", plane: "far", x: 6, y: 11.5, fromBottom: true, tilt: -11 },
  { name: "Loads", type: "explicit", plane: "distant", x: -38, y: 10, fromBottom: true, tilt: 25 },
  { name: "Thermal", type: "implicit", plane: "mid", x: 14, y: 8.5, fromBottom: true, tilt: -16 },
  { name: "UNO", type: "driver", plane: "far", x: -10, y: 7, fromBottom: true, tilt: 14 },
  { name: "Propulsion", type: "explicit", plane: "near", x: 28, y: 5.5, fromBottom: true, tilt: -28 },
  { name: "NLBGS", type: "solver", plane: "distant", x: -30, y: 4, fromBottom: true, tilt: 19 },
  { name: "Efficiency", type: "explicit", plane: "mid", x: 2, y: 2.5, fromBottom: true, tilt: -22 },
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
                [element.fromBottom ? "bottom" : "top"]: `${element.y}rem`,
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

        </section>

        {/* Its own block, below the fold: the hero is a full screen, so the
            screenshot is something you scroll to rather than something already
            half-showing under the button. */}
        <section className={styles.shot}>
          <AppWindow
            wide
            src="/img/app-connections.png"
            title="aerostructural-wing.json — Prelude"
            alt="Prelude with an aerostructural wing diagram open, connecting the optimizer to the structures discipline"
          />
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
