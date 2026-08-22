// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useMemo, useState } from "react";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import N2Figure from "../components/N2Figure";
import { HERO_DIAGRAM } from "../data/heroDiagram";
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

interface SiteFields {
  appVersion: string;
  repoOwner: string;
  repoName: string;
}

/**
 * What the app does, grouped by where it happens on the chart. Position is the
 * whole point of an N2 diagram — a link above the diagonal feeds forward and
 * one below feeds back — so the page is organized by the same rule rather than
 * by an arbitrary list of features.
 */
const CAPABILITIES: {
  region: string;
  glyph: GlyphKind;
  summary: string;
  items: { title: string; body: string }[];
}[] = [
  {
    region: "On the diagonal",
    glyph: "diagonal",
    summary: "The disciplines themselves.",
    items: [
      {
        title: "Elements that know what they are",
        body: "Explicit and implicit disciplines, drivers, solvers, data blocks, groups, and partitions — each drawn the way its type is drawn, and each carrying the inputs and outputs you give it.",
      },
      {
        title: "A type library you build once",
        body: "SNOPT, IPOPT, SLSQP, and the other drivers ship with the app. Add your own in the type editor and they are there in every diagram you open afterwards.",
      },
    ],
  },
  {
    region: "Off the diagonal",
    glyph: "upper",
    summary: "The couplings between them.",
    items: [
      {
        title: "Connect from the cell",
        body: "Click the off-diagonal cell where two disciplines meet and pick the variable. Only variables that actually exist on both ends are offered, so a chart cannot claim a coupling the model does not have.",
      },
      {
        title: "Feedback where feedback belongs",
        body: "Links above the diagonal feed forward, links below feed back, and the coupling point sits where the two meet. Collapse a group and its connections re-route to the box that replaced it.",
      },
    ],
  },
  {
    region: "Beyond the matrix",
    glyph: "outside",
    summary: "What you take away with you.",
    items: [
      {
        title: "Process lines over the top",
        body: "Draw the execution order across the diagram to show how the problem is actually solved, not just how it is wired.",
      },
      {
        title: "Figures, at the size the page wants",
        body: "Export SVG or PDF into a frame you set in inches, millimetres, or centimetres, with the diagram scaled and centred inside it. It is a figure, not a screenshot of one.",
      },
    ],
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

  const suggested = useMemo(
    () => DOWNLOADS.find((d) => d.platform === platform && d.primary) ?? null,
    [platform],
  );

  const link = (spec: (typeof DOWNLOADS)[number]) =>
    downloadUrl(spec, release, fields.repoOwner, fields.repoName);

  return (
    <Layout
      title="Augmented N2 diagram editor"
      description="Prelude is a desktop editor for augmented N2 diagrams — build a multidisciplinary optimization architecture and export it as a figure."
    >
      <main className={styles.page}>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>Augmented N2 diagram editor</p>
            <h1 className={styles.headline}>
              An N2 chart you can <em>edit</em>, not redraw.
            </h1>
            <p className={styles.lede}>
              Prelude builds the design structure matrix behind a multidisciplinary optimization
              problem: disciplines on the diagonal, couplings off it, the solution procedure drawn
              over the top. Then it exports the whole thing as a figure at the size your paper asks
              for.
            </p>

            <div className={styles.actions}>
              {suggested ? (
                <a className={styles.primaryAction} href={link(suggested)}>
                  <span>Download for {PLATFORM_LABELS[suggested.platform]}</span>
                  <span className={styles.actionMeta}>
                    {[
                      suggested.arch,
                      release.version,
                      // Only the releases API knows the size; saying nothing
                      // reads better than a dash where a number belongs.
                      downloadSize(suggested, release) === null
                        ? null
                        : formatSize(downloadSize(suggested, release)),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </a>
              ) : (
                <a className={styles.primaryAction} href="#downloads">
                  <span>Download Prelude</span>
                  <span className={styles.actionMeta}>Version {release.version}</span>
                </a>
              )}
              <Link className={styles.secondaryAction} to="/docs/quick-start">
                Read the quick start
              </Link>
            </div>

            <p className={styles.heroFine}>
              Free and open source under Apache-2.0. macOS, Windows, and Linux.
            </p>
          </div>

          <div className={styles.heroFigure}>
            <N2Figure
              input={HERO_DIAGRAM}
              caption="Fig. 1 — Aerostructural wing. Aerodynamics and structures are coupled both ways, so one link sits below the diagonal."
            />
          </div>
        </section>

        <section className={styles.section} id="downloads">
          <header className={styles.sectionHead}>
            <p className={styles.eyebrow}>Downloads</p>
            <h2 className={styles.sectionTitle}>Version {release.version}</h2>
            <p className={styles.sectionLede}>
              Every build below is from the same release.{" "}
              <a href={release.pageUrl}>Release notes and checksums</a> are on GitHub.
            </p>
          </header>

          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Platform</th>
                <th scope="col">File</th>
                <th scope="col">Architecture</th>
                <th scope="col">Size</th>
                <th scope="col">
                  <span className={styles.srOnly}>Download</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {DOWNLOADS.map((spec) => {
                const mine = spec.platform === platform;
                // The whole platform is lit, but only the download it leads
                // with is labelled — the tag is an answer to "which one",
                // and repeating it stops answering.
                const marked = mine && spec.primary === true;
                return (
                  <tr key={spec.id} className={mine ? styles.rowDetected : undefined}>
                    <th scope="row" className={styles.cellPlatform}>
                      {PLATFORM_LABELS[spec.platform]}
                      {marked && <span className={styles.detectedTag}>this machine</span>}
                    </th>
                    <td>
                      <span className={styles.fileLabel}>{spec.label}</span>
                      <span className={styles.fileNote}>{spec.note}</span>
                    </td>
                    <td className={styles.cellMono}>{spec.arch}</td>
                    <td className={styles.cellMono}>{formatSize(downloadSize(spec, release))}</td>
                    <td className={styles.cellAction}>
                      <a className={styles.rowAction} href={link(spec)}>
                        Download
                        <span className={styles.srOnly}>
                          {" "}
                          {spec.label} for {PLATFORM_LABELS[spec.platform]}
                        </span>
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <p className={styles.tableFine}>
            Prelude checks for updates on its own and installs them in place on macOS, Windows, and
            the AppImage. <Link to="/docs/install">Installation notes</Link> cover what each system
            asks you before it will run a new app.
          </p>
        </section>

        <section className={styles.section}>
          <header className={styles.sectionHead}>
            <p className={styles.eyebrow}>What it does</p>
            <h2 className={styles.sectionTitle}>Read the chart by position.</h2>
            <p className={styles.sectionLede}>
              An N2 diagram means something by where things sit. Prelude is organized the same way.
            </p>
          </header>

          <div className={styles.regions}>
            {CAPABILITIES.map((region) => (
              <section key={region.region} className={styles.region}>
                <MatrixGlyph kind={region.glyph} />
                <h3 className={styles.regionTitle}>{region.region}</h3>
                <p className={styles.regionSummary}>{region.summary}</p>
                <dl className={styles.regionList}>
                  {region.items.map((item) => (
                    <div key={item.title} className={styles.regionItem}>
                      <dt>{item.title}</dt>
                      <dd>{item.body}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </section>

        <section className={styles.closer}>
          <div>
            <h2 className={styles.closerTitle}>Start with a blank diagonal.</h2>
            <p className={styles.closerBody}>
              The quick start builds the diagram above from an empty file in about five minutes.
            </p>
          </div>
          <div className={styles.closerActions}>
            <Link className={styles.primaryAction} to="/docs/quick-start">
              <span>Quick start</span>
              <span className={styles.actionMeta}>Five minutes, one diagram</span>
            </Link>
            <Link className={styles.secondaryAction} to="/docs/intro">
              All documentation
            </Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}
