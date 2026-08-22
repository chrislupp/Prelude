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
  /** Which edge `x` is measured from. */
  side: "left" | "right";
  /** Distance from that edge, as a percentage of the hero's width. */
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
 * The rule that keeps the copy readable: anything whose x puts it under the
 * text is on the `deep` plane. `near` and `mid` stay in the margins either
 * side, where nothing is printed over them.
 */
const SCATTER: ScatteredElement[] = [
  // The margins — sharp, and clear of every word.
  { name: "SNOPT", type: "driver", plane: "near", side: "left", x: 4, y: 1.5, tilt: -8 },
  { name: "Aerodynamics", type: "explicit", plane: "mid", side: "left", x: 7, y: 8, tilt: 6 },
  { name: "Structures", type: "implicit", plane: "mid", side: "left", x: 3, y: 17.5, tilt: 7 },
  { name: "UNO", type: "driver", plane: "near", side: "left", x: 8, y: 25, tilt: 4 },
  { name: "Weights", type: "explicit", plane: "mid", side: "left", x: 5, y: 32, tilt: -5 },
  { name: "IPOPT", type: "driver", plane: "near", side: "right", x: 5, y: 3, tilt: 7 },
  { name: "Propulsion", type: "explicit", plane: "mid", side: "right", x: 8, y: 10.5, tilt: -5 },
  { name: "NLBGS", type: "solver", plane: "mid", side: "right", x: 3, y: 19, tilt: 6 },
  { name: "SLSQP", type: "driver", plane: "near", side: "right", x: 7, y: 26, tilt: 5 },
  { name: "Performance", type: "explicit", plane: "mid", side: "right", x: 4, y: 33, tilt: 4 },

  // Closing in on the text, still beside it.
  { name: "Newton", type: "solver", plane: "far", side: "left", x: 17, y: 12.5, tilt: -3 },
  { name: "Cost", type: "explicit", plane: "far", side: "left", x: 14, y: 22, tilt: 5 },
  { name: "Geometry", type: "datablock", plane: "far", side: "left", x: 19, y: 29.5, tilt: -6 },
  { name: "Broyden", type: "solver", plane: "far", side: "right", x: 16, y: 6.5, tilt: 6 },
  { name: "Efficiency", type: "explicit", plane: "far", side: "right", x: 14, y: 15.5, tilt: -4 },
  { name: "Trim", type: "implicit", plane: "far", side: "right", x: 18, y: 28, tilt: 7 },

  // Behind the words, where only the deep plane may go.
  { name: "Thermal", type: "implicit", plane: "deep", side: "left", x: 29, y: 5, tilt: 5 },
  { name: "Acoustics", type: "explicit", plane: "deep", side: "left", x: 38, y: 14.5, tilt: -6 },
  { name: "Atmosphere", type: "datablock", plane: "deep", side: "right", x: 31, y: 21.5, tilt: 6 },
  { name: "DOE", type: "driver", plane: "deep", side: "right", x: 41, y: 10, tilt: -4 },
  { name: "Mission", type: "explicit", plane: "deep", side: "left", x: 44, y: 30, tilt: 4 },
  { name: "Krylov", type: "solver", plane: "deep", side: "right", x: 26, y: 33, tilt: -7 },
];

function ScatteredElements() {
  return (
    <div className={styles.scatter} aria-hidden="true">
      {SCATTER.map((element) => {
        const { color, pill } = TYPE_STYLE[element.type];
        const plane = PLANES[element.plane];
        return (
          <span
            key={element.name}
            className={styles.track}
            style={
              {
                [element.side]: `${element.x}%`,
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
