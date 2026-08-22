// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useMemo, useState } from "react";
import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import N2Figure from "../components/N2Figure";
import { HERO_DIAGRAM } from "../data/heroDiagram";
import {
  DOWNLOADS,
  PLATFORM_LABELS,
  type DownloadSpec,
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
 * The element types, drawn as the app draws them and in the colours the
 * diagram itself uses. They float around the headline the way a product page
 * shows the things it works with — here that is the vocabulary you build a
 * diagram out of, not a set of logos.
 */
const FLOATING_TYPES = [
  { label: "driver", color: "#a06ee8", className: styles.chipTopLeft },
  { label: "implicit", color: "#6f9fe0", className: styles.chipLowLeft },
  { label: "solver", color: "#8e88e8", className: styles.chipTopRight },
  { label: "datablock", color: "#d4705f", className: styles.chipLowRight },
];

type GlyphKind = "diagonal" | "upper" | "outside";

/**
 * A three-by-three matrix with the region under discussion filled in. It says
 * the same thing the heading does, in the notation the reader already knows.
 */
function MatrixGlyph({ kind }: { kind: GlyphKind }) {
  const cells = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => ({ row, col })));
  const filled = ({ row, col }: { row: number; col: number }) =>
    kind === "diagonal" ? row === col : kind === "upper" ? col > row : false;

  return (
    <svg className={styles.regionGlyph} viewBox="0 0 32 32" aria-hidden="true">
      <g transform={kind === "outside" ? "scale(0.74)" : undefined}>
        {cells.map(({ row, col }) => (
          <rect
            key={`${row}-${col}`}
            x={col * 10.5 + 0.75}
            y={row * 10.5 + 0.75}
            width={9}
            height={9}
            rx={1.5}
            fill={filled({ row, col }) ? "var(--p-accent)" : "none"}
            stroke={filled({ row, col }) ? "none" : "var(--p-rule)"}
            strokeWidth={1}
          />
        ))}
      </g>
      {kind === "outside" && (
        <path
          d="M23 23 L30 30 M30 24.5 V30 H24.5"
          fill="none"
          stroke="var(--p-accent)"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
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

const REGIONS: { region: string; glyph: GlyphKind; body: string }[] = [
  {
    region: "On the diagonal",
    glyph: "diagonal",
    body: "Disciplines, drivers, solvers, and data blocks — each drawn as its type, each carrying the variables you give it.",
  },
  {
    region: "Off the diagonal",
    glyph: "upper",
    body: "The couplings. Above the diagonal a variable feeds forward; below it, back — which is what makes a problem coupled.",
  },
  {
    region: "Beyond the matrix",
    glyph: "outside",
    body: "Process lines over the top for the order it solves in, and an export at the figure size the page asks for.",
  },
];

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
  const { siteConfig } = useDocusaurusContext();
  const fields = siteConfig.customFields as unknown as SiteFields;
  const release = useLatestRelease(fields);
  const [platform, setPlatform] = useState<PlatformId | null>(null);

  useEffect(() => setPlatform(detectPlatform()), []);

  const link = (spec: DownloadSpec) => downloadUrl(spec, release, fields.repoOwner, fields.repoName);
  const primaries = useMemo(() => DOWNLOADS.filter((d) => d.primary), []);
  const extras = useMemo(() => DOWNLOADS.filter((d) => !d.primary), []);
  const suggested = useMemo(
    () => primaries.find((d) => d.platform === platform) ?? null,
    [primaries, platform],
  );
  const others = useMemo(
    () => primaries.filter((d) => d.platform !== suggested?.platform),
    [primaries, suggested],
  );

  return (
    <Layout
      title="Augmented N2 diagram editor"
      description="Prelude is a desktop editor for augmented N2 diagrams — build a multidisciplinary optimization architecture and export it as a figure."
    >
      <main className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroGrid} aria-hidden="true" />
          <div className={styles.heroCopy}>
            <div className={styles.chips} aria-hidden="true">
              {FLOATING_TYPES.map((type) => (
                <span
                  key={type.label}
                  className={`${styles.chip} ${type.className}`}
                  style={{ borderColor: type.color, color: type.color }}
                >
                  {type.label}
                </span>
              ))}
            </div>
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
              <a className={styles.primaryAction} href={suggested ? link(suggested) : "#downloads"}>
                {suggested ? `Download for ${PLATFORM_LABELS[suggested.platform]}` : "Download Prelude"}
              </a>
              <p className={styles.actionMeta}>
                {[
                  `Version ${release.version}`,
                  suggested?.arch,
                  suggested ? formatSize(downloadSize(suggested, release)) : null,
                ]
                  .filter((part) => part && part !== "—")
                  .join(" · ")}
              </p>
            </div>

            <a
              className={styles.ghostAction}
              href={`https://github.com/${fields.repoOwner}/${fields.repoName}`}
            >
              Read the source (Apache-2.0)
              <span aria-hidden="true"> ↗</span>
            </a>

            {others.length > 0 && (
              <p className={styles.alsoOn}>
                Also on:{" "}
                {others.map((spec, index) => (
                  <span key={spec.id}>
                    {index > 0 && <span className={styles.alsoDot}> · </span>}
                    <a href={link(spec)}>{PLATFORM_LABELS[spec.platform]}</a>
                  </span>
                ))}
              </p>
            )}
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

        <section className={styles.section} id="downloads">
          <div className={styles.inner}>
            <header className={styles.sectionHead}>
              <p className={styles.eyebrow}>Downloads</p>
              <h2 className={styles.sectionTitle}>Get Prelude {release.version}</h2>
              <p className={styles.sectionLede}>
                Every build below comes from the same release.{" "}
                <a href={release.pageUrl}>Release notes and checksums</a> are on GitHub.
              </p>
            </header>

            <div className={styles.strip}>
              {primaries.map((spec) => {
                const size = downloadSize(spec, release);
                const mine = spec.platform === platform;
                return (
                  <a
                    key={spec.id}
                    className={mine ? `${styles.cell} ${styles.cellMine}` : styles.cell}
                    href={link(spec)}
                  >
                    <span className={styles.cellHead}>
                      <span className={styles.cellPlatform}>{PLATFORM_LABELS[spec.platform]}</span>
                      {mine && <span className={styles.cellTag}>this machine</span>}
                    </span>
                    <span className={styles.cellFile}>{spec.fileName(release.version)}</span>
                    <span className={styles.cellMeta}>
                      {spec.arch}
                      {size !== null && ` · ${formatSize(size)}`}
                    </span>
                    <span className={styles.cellNote}>{spec.note}</span>
                  </a>
                );
              })}
            </div>

            <ul className={styles.checkRow}>
              <Check>Signed and notarized on macOS.</Check>
              <Check>Updates itself in place.</Check>
              <Check>No account, no telemetry.</Check>
            </ul>

            <p className={styles.stripFine}>
              Also available:{" "}
              {extras.map((spec, index) => (
                <span key={spec.id}>
                  {index > 0 && ", "}
                  <a href={link(spec)}>
                    {PLATFORM_LABELS[spec.platform]} {spec.label.toLowerCase()}
                  </a>
                </span>
              ))}
              .
              <br />
              <Link to="/docs/install">Installation notes</Link> cover what each system asks you
              before it will run a new app.
            </p>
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

        <section className={styles.section}>
          <div className={`${styles.inner} ${styles.split} ${styles.splitFlip}`}>
            <div className={styles.splitCopy}>
              <p className={styles.eyebrow}>The output</p>
              <h2 className={styles.sectionTitle}>This is the actual output.</h2>
              <p className={styles.sectionLede}>
                The diagram beside this is not a picture of a Prelude export. It is drawn in your browser
                by <a href="https://www.npmjs.com/package/mdo-n2">mdo-n2</a>, the same library the
                app renders and exports with, from the same file the quick start builds.
              </p>
              <ul className={styles.checkList}>
                <Check>Elements land on the diagonal in execution order.</Check>
                <Check>
                  Aerodynamics and structures are coupled both ways, so one link sits below the
                  diagonal.
                </Check>
                <Check>Diagram files are plain JSON you can generate.</Check>
              </ul>
            </div>
            <figure className={`${styles.window} ${styles.paperWindow}`}>
              <div className={styles.windowBar}>
                <span className={styles.dots} aria-hidden="true">
                  <i /> <i /> <i />
                </span>
                <span className={styles.windowTitle}>aerostructural-wing.svg</span>
              </div>
              <N2Figure input={HERO_DIAGRAM} />
            </figure>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.inner}>
            <header className={styles.sectionHead}>
              <p className={styles.eyebrow}>How to read it</p>
              <h2 className={styles.sectionTitle}>Position is the meaning.</h2>
              <p className={styles.sectionLede}>
                An N2 diagram says something by where things sit. Prelude is organized the same way.
              </p>
            </header>
            <div className={styles.strip}>
              {REGIONS.map((region) => (
                <div key={region.region} className={styles.cell}>
                  <MatrixGlyph kind={region.glyph} />
                  <span className={styles.cellPlatform}>{region.region}</span>
                  <span className={styles.cellNote}>{region.body}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.closer}>
          <div className={styles.inner}>
            <p className={styles.eyebrow}>Open source</p>
            <h2 className={styles.closerTitle}>Start with a blank diagonal.</h2>
            <p className={styles.closerLede}>
              The quick start builds the diagram above from an empty file in about five minutes.
            </p>
            <div className={styles.closerActions}>
              <a className={styles.primaryAction} href={suggested ? link(suggested) : "#downloads"}>
                {suggested ? `Download for ${PLATFORM_LABELS[suggested.platform]}` : "Download Prelude"}
              </a>
              <Link className={styles.secondaryAction} to="/docs/quick-start">
                Read the quick start
              </Link>
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
