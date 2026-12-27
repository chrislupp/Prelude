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

import { useEffect, useRef, useState } from "react";
import { select } from "d3";
import { convert, type N2Input } from "mdo-n2";
import wing from "@site/static/examples/wing.json";
import solvedWing from "../data/wing-solver.json";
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
  bundledRelease,
  fetchRelease,
  formatSize,
} from "../lib/release";
import { heroMotion } from "../lib/heroMotion";
import inspectorImage from "@site/docs/img/inspector.png";
import connectionsImage from "@site/static/img/app-connections.png";
import processImage from "@site/docs/img/process-draft.png";
import problemsImage from "@site/docs/img/problems.png";
import libraryImage from "@site/docs/img/library.png";
import viewsImage from "@site/docs/img/views.png";
import styles from "./index.module.css";

interface SiteFields {
  appVersion: string;
  repoOwner: string;
  repoName: string;
}

// Match the dark canvas colours and element shapes in the editor.
const TYPE_STYLE = {
  driver: { color: "#d7a6e6", pill: true },
  solver: { color: "#aba6e0", pill: true },
  explicit: { color: "#a9c7e8", pill: false },
  implicit: { color: "#8fb8e6", pill: false },
  datablock: { color: "#e6a092", pill: false },
} as const;

interface ScatteredElement {
  name: string;
  diagramId?: string;
  type: keyof typeof TYPE_STYLE;
  plane: "near" | "mid" | "far" | "distant";
  // Centre of the rotated tile, as percentages of the hero.
  x: number;
  y: number;
  tilt: number;
  // On narrow screens the two bands sit above and below the copy.
  compact?: [xPercent: number, edge: "top" | "bottom", insetRem: number];
}

const SCATTER: ScatteredElement[] = [
  // Above the headline
  { name: "Geometry", type: "datablock", plane: "far", x: 7, y: 9, tilt: 23 },
  { name: "Optimizer", diagramId: "opt", type: "driver", plane: "near", x: 17, y: 20, tilt: -17, compact: [20, "top", 5.2] },
  { name: "Solver", diagramId: "solver", type: "solver", plane: "mid", x: 32, y: 9, tilt: 13, compact: [48, "top", 2.5] },
  { name: "Range", type: "explicit", plane: "distant", x: 44, y: 12, tilt: 21 },
  { name: "Krylov", type: "solver", plane: "far", x: 56, y: 7, tilt: -18, compact: [49, "top", 6.4] },
  { name: "Materials", type: "datablock", plane: "near", x: 73, y: 9, tilt: 12 },
  { name: "Efficiency", type: "explicit", plane: "distant", x: 91, y: 10, tilt: -29 },

  // Left of the copy
  { name: "Loads", type: "explicit", plane: "mid", x: 8, y: 33, tilt: 11 },
  { name: "Direct", type: "solver", plane: "distant", x: 17, y: 36, tilt: -28 },
  { name: "Aerodynamics", diagramId: "aero", type: "explicit", plane: "near", x: 11, y: 54, tilt: -12, compact: [24, "bottom", 9.4] },
  { name: "Balance", type: "implicit", plane: "far", x: 7, y: 79, tilt: -9 },
  { name: "Broyden", type: "solver", plane: "mid", x: 14, y: 68, tilt: 24 },

  // Right of the copy
  { name: "Structures", diagramId: "struct", type: "implicit", plane: "near", x: 85, y: 28, tilt: -16, compact: [80, "top", 4.3] },
  { name: "IPOPT", type: "driver", plane: "far", x: 92, y: 42, tilt: -13 },
  { name: "Stability", type: "explicit", plane: "distant", x: 84, y: 44, tilt: 13 },
  { name: "Newton", type: "solver", plane: "near", x: 88, y: 60, tilt: 14, compact: [80, "bottom", 8.6] },
  { name: "Atmosphere", type: "datablock", plane: "far", x: 93, y: 79, tilt: 12 },

  // Below the actions
  { name: "Weights", type: "explicit", plane: "distant", x: 16, y: 90, tilt: -15 },
  { name: "Thermal", type: "implicit", plane: "near", x: 28, y: 85, tilt: -12 },
  { name: "NLBGS", type: "solver", plane: "far", x: 42, y: 82, tilt: 16, compact: [51, "bottom", 6.9] },
  { name: "Performance", diagramId: "perf", type: "explicit", plane: "mid", x: 56, y: 88, tilt: -8, compact: [74, "bottom", 3.2] },
  { name: "SLSQP", type: "driver", plane: "near", x: 71, y: 83, tilt: 22, compact: [23, "bottom", 2.9] },
  { name: "Acoustics", type: "explicit", plane: "far", x: 80, y: 73, tilt: -26 },
  { name: "Propulsion", type: "explicit", plane: "mid", x: 88, y: 87, tilt: -11 },
];

function useDiagram(
  svg: React.RefObject<SVGSVGElement | null>,
  model: typeof wing | typeof solvedWing,
  showProcess = false,
) {
  useEffect(() => {
    // Layout measures labels on a canvas, which only exists in the browser.
    const node = svg.current!;
    const { data } = convert(model as N2Input);
    if (showProcess) data.addProcess(solvedWing.processes[0].steps, true);
    data.isDarkMode = true;
    data.style = {
      elements: {
        driver: { strokeColor: "#d7a6e6" },
        explicit: { strokeColor: "#c5cfdc" },
        implicit: { strokeColor: "#6fa8f0" },
        solver: { strokeColor: "#aba6e0" },
      },
      fill: { darkMode: "#1e2e45" },
      connection: { lineColor: "#2b3e59" },
      process: { lineColor: "#e9eef5" },
      couplingPoint: { fill: "#0e1826", stroke: "#c5cfdc" },
    };
    data.createDiagram(0, 0, select(node));
    const { x, y, width, height } = node.getBBox();
    node.setAttribute("viewBox", `${x - 3} ${y - 3} ${width + 6} ${height + 6}`);
    return () => node.replaceChildren();
  }, [model, showProcess]);
}

function Hero({ children }: { children: React.ReactNode }) {
  const hero = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  useDiagram(svg, solvedWing);

  useEffect(() => {
    const track = hero.current!;
    const stage = scene.current!;
    const diagram = svg.current!;
    const field = diagram.parentElement!;
    const staticHero = window.matchMedia("(prefers-reduced-motion: reduce), (max-height: 34rem)");
    let frame = 0;
    let start = 0;
    let distance = 0;

    // Use the rendered groups throughout the animation. Their final positions
    // and the connections both come from mdo-n2.
    const tiles = field.querySelectorAll<HTMLElement>("[data-target]");
    const targets = Array.from(tiles, tile => {
      const rect = diagram.querySelector<SVGRectElement>(`rect[id="${tile.dataset.target}"]`);
      return rect && { tile, rect, group: rect.parentElement! };
    }).filter(target => target !== null);

    // Avoid duplicate IDs with the separate diagnostics preview.
    diagram.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
    diagram.querySelectorAll("polyline").forEach(line => line.setAttribute("pathLength", "1"));

    // Retain the static layout if the renderer changes its markup.
    if (targets.length !== tiles.length) return;

    let lastProgress = -1;
    const update = () => {
      frame = 0;
      const progress = Math.max(0, Math.min(1, (window.scrollY - start) / distance));
      if (progress === lastProgress) return;
      lastProgress = progress;
      const motion = heroMotion(progress);
      for (const [name, value] of Object.entries(motion)) {
        stage.style.setProperty(`--${name}`, String(value));
      }
      stage.toggleAttribute("data-diagram", motion.exit === 1);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    // Convert the responsive tile centres to SVG coordinates on resize.
    // getBBox ignores the group's transform, even midway through the animation.
    const measure = () => {
      start = track.getBoundingClientRect().top + window.scrollY - parseFloat(getComputedStyle(stage).top);
      distance = track.offsetHeight - stage.offsetHeight;
      if (distance <= 0) return;
      const bounds = diagram.viewBox.baseVal;
      const viewport = diagram.getBoundingClientRect();
      const unit = viewport.width / bounds.width;
      if (!unit) return;
      const origin = field.getBoundingClientRect();
      for (const { tile, rect, group } of targets) {
        const box = rect.getBBox();
        const x = bounds.x + (origin.left + tile.offsetLeft - viewport.left) / unit;
        const y = bounds.y + (origin.top + tile.offsetTop - viewport.top) / unit;
        group.style.setProperty("--dx", `${x - box.x - box.width / 2}px`);
        group.style.setProperty("--dy", `${y - box.y - box.height / 2}px`);
        group.style.setProperty("--size", String(tile.offsetWidth / (box.width * unit)));
        group.style.setProperty("--tilt", tile.style.getPropertyValue("--tilt"));
        group.style.setProperty("--drop", `${Math.min(0.075 * tile.offsetTop, 60) / unit}px`);
      }
      update();
    };
    const observer = new ResizeObserver(measure);
    const stop = () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      frame = 0;
      lastProgress = -1;
      track.removeAttribute("data-animated");
      stage.removeAttribute("data-diagram");
      stage.removeAttribute("style");
    };
    const syncMotion = () => {
      if (staticHero.matches) return stop();
      track.setAttribute("data-animated", "");
      measure();
      observer.observe(track);
      observer.observe(field);
      observer.observe(diagram);
      window.addEventListener("scroll", onScroll, { passive: true });
    };
    syncMotion();
    staticHero.addEventListener("change", syncMotion);
    return () => {
      staticHero.removeEventListener("change", syncMotion);
      stop();
    };
  }, []);

  return (
    <section ref={hero} className={styles.hero}>
      <div ref={scene} className={styles.scene}>
        <div className={styles.scatter} aria-hidden="true">
          {SCATTER.map(({ name, diagramId, type, plane, x, y, tilt, compact }) => {
            const { color, pill } = TYPE_STYLE[type];
            return (
              <span
                key={name}
                className={styles.tile}
                data-plane={plane}
                data-compact={compact?.[1]}
                data-target={diagramId}
                style={{
                  "--x": `${x}%`,
                  "--y": `${y}%`,
                  "--tilt": `${tilt}deg`,
                  "--compact-x": compact && `${compact[0]}%`,
                  "--inset": compact && `${compact[2]}rem`,
                  color,
                  borderRadius: pill ? "999px" : "10px",
                } as React.CSSProperties}
              >
                {name}
              </span>
            );
          })}
          <svg ref={svg} className={styles.assembled} />
        </div>
        <div
          className={styles.heroCopy}
          onFocus={event => {
            if (event.target.matches(":focus-visible") && scene.current?.hasAttribute("data-diagram")) {
              window.scrollTo({ top: 0, behavior: "instant" });
            }
          }}
        >
          {children}
        </div>
      </div>
    </section>
  );
}

/** A screenshot of the app, in a window of its own. */
function AppWindow({ src, title, alt }: { src: string; title: string; alt: string }) {
  return (
    <figure className={styles.window}>
      <div className={styles.windowBar}>
        <span className={styles.dots} aria-hidden="true">
          <i /> <i /> <i />
        </span>
        <span className={styles.windowTitle}>{title}</span>
      </div>
      <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`Enlarge screenshot: ${alt}`}>
        <img className={styles.windowShot} src={src} alt={alt} loading="lazy" />
      </a>
    </figure>
  );
}

function useLatestRelease(fields: SiteFields): ReleaseInfo {
  const [release, setRelease] = useState<ReleaseInfo>(() =>
    bundledRelease(fields.repoOwner, fields.repoName, fields.appVersion),
  );

  useEffect(() => {
    let cancelled = false;
    fetchRelease(fields.repoOwner, fields.repoName, fields.appVersion).then((latest) => {
      if (latest && !cancelled) setRelease(latest);
    });
    return () => {
      cancelled = true;
    };
  }, [fields.repoOwner, fields.repoName, fields.appVersion]);

  return release;
}

export default function Home() {
  const { siteConfig } = useDocusaurusContext();
  const fields = siteConfig.customFields as unknown as SiteFields;
  const release = useLatestRelease(fields);
  const [platform, setPlatform] = useState<PlatformId | null>(null);

  useEffect(() => setPlatform(detectPlatform()), []);

  const suggested = platform ? DOWNLOADS[platform] : null;
  const size = suggested ? downloadSize(suggested, release) : null;

  return (
    <Layout
      title="Augmented N2 diagram editor"
      description="Create, edit, and view augmented N2 diagrams for multidisciplinary design optimization."
    >
      <main className={styles.page}>
        <Hero>
          <h1 className={styles.headline}>
            Augmented N2
            <br />
            diagram editor
          </h1>
          <p className={styles.lede}>
            Create, edit, and view diagrams for multidisciplinary design optimization.
            Show how analyses exchange data and the order in which they run.
          </p>

          <div className={styles.actions}>
            <a
              className={styles.primaryAction}
              href={suggested
                ? downloadUrl(suggested, release, fields.repoOwner, fields.repoName)
                : "#downloads"}
            >
              {suggested ? `Download for ${PLATFORM_LABELS[suggested.platform]}` : "Download Prelude"}
            </a>
            <a className={styles.secondaryAction} href="#editor">Explore the editor ↓</a>
          </div>

          <p className={styles.actionMeta}>
            {[
              `Version ${release.version}`,
              suggested?.arch,
              size === null ? null : formatSize(size),
            ]
              .filter(Boolean)
              .join(" · ")}
            {suggested && <> · <a href="#downloads">Other platforms</a></>}
          </p>
        </Hero>

        <EditorTour />
        <Diagnostics />

        <section className={styles.section}>
          <div className={`${styles.inner} ${styles.split}`}>
            <div>
              <h2 className={styles.sectionTitle}>Already using OpenMDAO?</h2>
              <p className={styles.sectionLede}>
                The report plugin included with Prelude generates an editable diagram when
                you run your model. It brings over components, groups, solvers, and connections.
              </p>
              <p className={styles.sectionLede}>
                Use the diagram to try a different arrangement of analyses without changing
                your Python code.
              </p>
            </div>
            <div className={styles.report}>
              <p>Example run on macOS or Linux</p>
              <pre><code>OPENMDAO_REPORTS=n2,prelude python model.py</code></pre>
              <p>Generated reports</p>
              <ul>
                <li><code>n2.html</code>OpenMDAO report</li>
                <li><code>prelude.json</code>Editable diagram</li>
              </ul>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className={`${styles.inner} ${styles.split} ${styles.export}`}>
            <AppWindow
              src={useBaseUrl("/img/app-export.png")}
              title="Export — 6 × 3.5 in"
              alt="A diagram sized to six inches wide in the SVG export preview."
            />
            <div>
              <h2 className={styles.sectionTitle}>Figures for papers and presentations</h2>
              <p className={styles.sectionLede}>
                Set the page width to match a journal column and the labels to match your
                body text. Prelude flags cropped diagrams and text smaller than 8 points
                before you export a vector PDF or SVG.
              </p>
              <p className={styles.sectionLede}>
                Share the JSON file when a colleague needs to edit the model. It includes
                your element definitions and saved views.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section} id="downloads">
          <div className={`${styles.inner} ${styles.split}`}>
            <div>
              <h2 className={styles.sectionTitle}>Download Prelude</h2>
              <p className={styles.sectionLede}>
                Free and open source under the Apache 2.0 license.
                {" "}<a href={release.pageUrl}>Release notes for {release.version}</a>
              </p>
            </div>
            <div className={styles.downloads}>
              {Object.values(DOWNLOADS).map(spec => {
                const bytes = downloadSize(spec, release);
                return (
                  <a key={spec.platform} href={downloadUrl(spec, release, fields.repoOwner, fields.repoName)}>
                    <strong>{PLATFORM_LABELS[spec.platform]}</strong>
                    <span>{spec.arch}</span>
                    {bytes !== null && <span>{formatSize(bytes)}</span>}
                    <span aria-hidden="true">↓</span>
                  </a>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}

const tools = [
  {
    label: "Elements",
    image: inspectorImage,
    alt: "The element inspector for Aerodynamics, with inputs and outputs.",
    description: "Define disciplines, drivers, and solvers. Drag them along the diagonal to change their order while keeping their connections intact.",
  },
  {
    label: "Connections",
    image: connectionsImage,
    alt: "The connection editor showing the variables exchanged by two disciplines.",
    description: "Connect outputs to inputs by name. When two analyses exchange several variables, one circle in the matrix lists them all.",
  },
  {
    label: "Processes",
    image: processImage,
    alt: "A four-step process that starts and ends at a solver.",
    description: "Draw the order in which the analyses run. Separate process lines can show an inner solver loop and an outer optimization loop.",
  },
  {
    label: "Problems",
    image: problemsImage,
    alt: "The Problems panel highlights two elements in a feedback loop and offers to add a solver.",
    description: "Select an error or warning to highlight the affected elements and connections. Review the suggested fix before applying it.",
  },
  {
    label: "Library",
    image: libraryImage,
    alt: "The Element Library showing the selected type’s versions, inputs, and outputs.",
    description: "Define an analysis once and reuse its inputs and outputs across diagrams. Save a group to reuse several elements with their connections intact.",
  },
  {
    label: "Saved views",
    image: viewsImage,
    alt: "A saved overview with three analyses folded into a single group.",
    description: "Save a view of the full model and another of a single subsystem. Switch between them during a review without maintaining separate diagrams.",
  },
];

function EditorTour() {
  const [active, setActive] = useState(tools[0]);
  return (
    <section className={styles.section} id="editor">
      <div className={styles.inner}>
        <h2 className={styles.sectionTitle}>Explore the editor</h2>
        <div className={styles.tools} role="group" aria-label="Editor previews">
          {tools.map(tool => (
            <button type="button" key={tool.label} title={`Preview ${tool.label}`}
              aria-pressed={tool === active} onClick={() => setActive(tool)}>
              {tool.label}
            </button>
          ))}
        </div>
        <p className={styles.caption} aria-live="polite">{active.description}</p>
        <AppWindow src={active.image} title={`Prelude — ${active.label}`} alt={active.alt} />
      </div>
    </section>
  );
}

function Diagnostics() {
  const [stage, setStage] = useState("Before fix");
  const svg = useRef<SVGSVGElement>(null);
  const model = stage === "Before fix" ? wing : solvedWing;
  const showProcess = stage === "Run order";

  useDiagram(svg, model, showProcess);

  return (
    <section className={styles.section} id="diagnostics">
      <div className={`${styles.inner} ${styles.split}`}>
        <div>
          <h2 className={styles.sectionTitle}>Diagram diagnostics</h2>
          <p className={styles.sectionLede}>
            Prelude checks connections and execution order as you edit.
            Select an error or warning in the Problems panel to highlight
            the affected part of the diagram.
          </p>
          <p className={styles.sectionLede}>
            When Prelude suggests a fix, the panel explains what will change.
            You can apply the fix there or edit the diagram yourself.
          </p>
        </div>
        <figure className={styles.example}>
          <div className={styles.tools} role="group" aria-label="Missing solver warning">
            {["Before fix", "After fix", "Run order"].map(label => (
              <button type="button" key={label} title={`Show diagram — ${label}`}
                aria-pressed={stage === label} onClick={() => setStage(label)}>
                {label}
              </button>
            ))}
          </div>
          <svg ref={svg} role="img" aria-label={`Feedback loop — ${stage}`} />
          <figcaption aria-live="polite">
            {stage === "Before fix"
              ? "Two analyses depend on each other’s outputs. Prelude flags the loop because it has no solver."
              : showProcess
                ? "The arrows show a process that starts and ends at the solver."
                : "The fix adds a solver to coordinate repeated runs of the two analyses."}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
