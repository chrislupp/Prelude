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
 * overtakes the page as you scroll, while a far one lags behind it. Getting
 * every cue to agree with the parallax rate is what makes the scatter read as
 * depth rather than as tiles of assorted sizes.
 *
 * `deep` is the plane for anything that passes behind the words. It is dim
 * enough and far enough out of focus that the copy on top of it stays the
 * sharpest thing on the page, which is the only reason a tile is allowed
 * there at all.
 */
const PLANES = {
  near: { className: "planeNear", depth: -0.16 },
  mid: { className: "planeMid", depth: 0.04 },
  far: { className: "planeFar", depth: 0.2 },
  deep: { className: "planeDeep", depth: 0.32 },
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
 * What turns up on a diagonal, tumbled around the headline: the optimizers the
 * element library ships, the solvers that converge a coupled group, and the
 * disciplines they drive. Naming them is the point — "driver" describes a
 * shape, SNOPT tells you what the shape is for. A name repeats where the
 * second one lands well away from the first, the way a real problem runs the
 * same solver in more than one place.
 *
 * What decides a tile's plane is whether a word is printed where it lands, not
 * what kind of element it is. Every plane carries drivers, solvers, and
 * disciplines alike — sort them by type and the scatter separates into a
 * stream per type, which is the one thing it must not look like.
 *
 * The copy has a silhouette rather than a bounding box, and a sharp tile is
 * allowed anywhere outside it — which is what stops the foreground collecting
 * in the margins. Roughly, by height:
 *
 *   above the headline, and below the last link   nothing printed, so anywhere
 *   the headline                                  clear of 26rem either side
 *   the paragraph                                 clear of 21rem
 *   the buttons                                   clear of 13rem
 *   the version and the source link               clear of 9rem
 *
 * A tile grows rightwards from its x, so the ones to the right of centre sit
 * at a smaller number the longer their name is.
 */
const SCATTER: ScatteredElement[] = [
  // Above the headline — nothing is printed here, so any plane may cross the
  // middle.
  { name: "COBYLA", type: "driver", plane: "mid", x: -8, y: 4.2, tilt: -5 },
  { name: "Materials", type: "datablock", plane: "near", x: 10, y: 4.6, tilt: 6 },
  { name: "Trim", type: "implicit", plane: "mid", x: -28, y: 5.2, tilt: 4 },
  { name: "Range", type: "explicit", plane: "mid", x: 26, y: 3.8, tilt: -6 },
  { name: "Weights", type: "explicit", plane: "far", x: -33, y: 6.5, tilt: 5 },

  // The headline: 26rem either side of centre is spoken for.
  { name: "SNOPT", type: "driver", plane: "near", x: -41, y: 8.5, tilt: -8 },
  { name: "IPOPT", type: "driver", plane: "near", x: 37, y: 9, tilt: 7 },
  { name: "Aerodynamics", type: "explicit", plane: "mid", x: -38, y: 15, tilt: 6 },
  { name: "Propulsion", type: "explicit", plane: "mid", x: 31, y: 14.5, tilt: -5 },
  { name: "Broyden", type: "solver", plane: "far", x: -28, y: 11.5, tilt: -3 },
  { name: "NLBGJ", type: "solver", plane: "far", x: 27, y: 17, tilt: 6 },
  { name: "Newton", type: "solver", plane: "deep", x: -20, y: 8, tilt: 5 },
  { name: "DOE", type: "driver", plane: "deep", x: 3, y: 9.8, tilt: -6 },
  { name: "Acoustics", type: "explicit", plane: "deep", x: -9, y: 12.5, tilt: 6 },
  { name: "SLSQP", type: "driver", plane: "deep", x: 17, y: 11.5, tilt: 4 },
  { name: "Krylov", type: "solver", plane: "deep", x: 8, y: 15.8, tilt: -5 },
  { name: "Balance", type: "implicit", plane: "deep", x: -24, y: 16.5, tilt: 4 },

  // The paragraph: 21rem either side, so the foreground comes five rem closer.
  { name: "Structures", type: "implicit", plane: "mid", x: -34, y: 19, tilt: 7 },
  { name: "NLBGS", type: "solver", plane: "mid", x: 23, y: 18.5, tilt: 6 },
  { name: "Geometry", type: "datablock", plane: "near", x: -32, y: 22.5, tilt: -6 },
  { name: "Weights", type: "explicit", plane: "mid", x: 27, y: 22, tilt: 4 },
  { name: "Materials", type: "datablock", plane: "far", x: -25, y: 20.5, tilt: 5 },
  { name: "Atmosphere", type: "datablock", plane: "deep", x: -14, y: 19.5, tilt: -5 },
  { name: "IPOPT", type: "driver", plane: "deep", x: 20, y: 19.8, tilt: 5 },
  { name: "Cost", type: "explicit", plane: "deep", x: 11, y: 21.5, tilt: -4 },
  { name: "Direct", type: "solver", plane: "deep", x: -4, y: 22.8, tilt: 6 },

  // Between the paragraph and the buttons: clear all the way across.
  { name: "Cost", type: "explicit", plane: "near", x: -13, y: 24.5, tilt: -6 },
  { name: "Broyden", type: "solver", plane: "mid", x: 6, y: 24.4, tilt: 5 },
  { name: "Krylov", type: "solver", plane: "near", x: 20, y: 24.8, tilt: -4 },
  { name: "Emissions", type: "explicit", plane: "mid", x: -30, y: 25, tilt: 4 },
  { name: "COBYLA", type: "driver", plane: "far", x: 33, y: 25.5, tilt: 6 },

  // The buttons: only 13rem either side, so the foreground closes right in.
  { name: "UNO", type: "driver", plane: "near", x: -38, y: 27.5, tilt: 4 },
  { name: "SLSQP", type: "driver", plane: "near", x: 34, y: 26.8, tilt: 5 },
  { name: "Loads", type: "explicit", plane: "near", x: -20, y: 26.6, tilt: 6 },
  { name: "Stability", type: "explicit", plane: "mid", x: 14, y: 28.8, tilt: 4 },
  { name: "Mission", type: "explicit", plane: "mid", x: -24, y: 28.6, tilt: -6 },
  { name: "Acoustics", type: "explicit", plane: "mid", x: 24, y: 28.2, tilt: 5 },
  { name: "SNOPT", type: "driver", plane: "deep", x: 14, y: 26.4, tilt: -5 },
  { name: "Mission", type: "explicit", plane: "deep", x: -19, y: 27.2, tilt: 5 },

  // The version line and the source link: 9rem either side.
  { name: "Balance", type: "implicit", plane: "near", x: -18, y: 30.4, tilt: -5 },
  { name: "Newton", type: "solver", plane: "mid", x: 10, y: 32.2, tilt: -4 },
  { name: "Performance", type: "explicit", plane: "mid", x: 28, y: 30.2, tilt: 4 },
  { name: "NLBGJ", type: "solver", plane: "mid", x: -32, y: 31.8, tilt: 6 },
  { name: "Efficiency", type: "explicit", plane: "far", x: 18, y: 31.4, tilt: -6 },
  { name: "Trim", type: "implicit", plane: "deep", x: 2, y: 29.6, tilt: 5 },
  { name: "Loads", type: "explicit", plane: "deep", x: -6, y: 31.6, tilt: -4 },

  // Below the last link, and above the screenshot: open again.
  { name: "Thermal", type: "implicit", plane: "near", x: -7, y: 34.8, tilt: -5 },
  { name: "Direct", type: "solver", plane: "near", x: 8, y: 36.6, tilt: 6 },
  { name: "Aerodynamics", type: "explicit", plane: "mid", x: 24, y: 34.2, tilt: -6 },
  { name: "DOE", type: "driver", plane: "mid", x: -26, y: 35.5, tilt: 5 },
  { name: "Atmosphere", type: "datablock", plane: "mid", x: -40, y: 34, tilt: -4 },
  { name: "Propulsion", type: "explicit", plane: "far", x: -19, y: 33.9, tilt: 5 },
  { name: "NLBGS", type: "solver", plane: "deep", x: 19, y: 37.2, tilt: -5 },
  { name: "Geometry", type: "datablock", plane: "deep", x: -11, y: 37.6, tilt: 4 },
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
