// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";
import type { N2Input } from "mdo-n2";
import styles from "./N2Figure.module.css";

interface N2FigureProps {
  input: N2Input;
  /** Figure caption, set like one in a paper. */
  caption: string;
}

/**
 * A diagram drawn by mdo-n2 — the library the app renders with — rather than a
 * picture of one. The page therefore cannot show a diagram Prelude would not
 * produce, and the sample stays a real file the docs can quote.
 *
 * Everything happens after mount: the layout measures text through a canvas
 * context, which the static build has no way to do, and the result would be
 * thrown away by hydration anyway.
 */
export default function N2Figure({ input, caption }: N2FigureProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const svgNode = svgRef.current;
    if (!svgNode) return;
    let cancelled = false;

    (async () => {
      try {
        const [{ convert }, d3] = await Promise.all([import("mdo-n2"), import("d3")]);
        if (cancelled || !svgRef.current) return;

        const { data } = convert(input);
        // Roomier boxes than the library's default and the site's own face, so
        // the figure matches what the app draws with its Classic style.
        data.style = {
          text: { fontFamily: "IBM Plex Sans", fontSize: 15 },
          dimensions: {
            minWidth: 96,
            maxWidth: 260,
            paddingHorizontal: 16,
            paddingVertical: 34,
            cornerRadius: 10,
            strokeWidth: 2,
          },
        };

        const svg = d3.select(svgRef.current);
        svg.selectAll("*").remove();
        data.createDiagram(0, 0, svg as never);

        // The library lays the diagram out in its own coordinates and leaves
        // sizing to the caller; a viewBox around the drawn bounds is what makes
        // the figure scale with the column instead of overflowing it.
        const box = svgRef.current.getBBox();
        const pad = 24;
        svg.attr(
          "viewBox",
          `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`,
        );

        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced) return;

        // The diagram assembles the way it is read: elements settle onto the
        // diagonal in execution order, the couplings are routed between them,
        // and the coupling points land last.
        const elements = svg.selectAll<SVGGElement, unknown>("g.element-group");
        const elementCount = elements.size();
        const step = 110;

        elements
          .style("opacity", 0)
          .style("transform", "translateY(8px)")
          .style("transform-box", "fill-box")
          .transition()
          .delay((_, i) => i * step)
          .duration(420)
          .style("opacity", 1)
          .style("transform", "translateY(0px)");

        const linesStart = elementCount * step + 120;
        svg
          .selectAll<SVGPolylineElement, unknown>("#connections polyline")
          .each(function () {
            const length = this.getTotalLength();
            d3.select(this)
              .attr("stroke-dasharray", `${length} ${length}`)
              .attr("stroke-dashoffset", length)
              .transition()
              .delay(linesStart)
              .duration(650)
              .attr("stroke-dashoffset", 0)
              .on("end", function () {
                // A dash pattern left behind would fight any future repaint.
                d3.select(this).attr("stroke-dasharray", null).attr("stroke-dashoffset", null);
              });
          });

        svg
          .selectAll<SVGCircleElement, unknown>("#coupling circle")
          .each(function () {
            const radius = Number(d3.select(this).attr("r"));
            d3.select(this)
              .attr("r", 0)
              .transition()
              .delay(linesStart + 420)
              .duration(320)
              .attr("r", radius);
          });
      } catch {
        // A figure that will not draw is not worth an error on a download page.
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [input]);

  return (
    <figure className={styles.figure}>
      <div className={styles.paper}>
        <svg
          ref={svgRef}
          className={styles.canvas}
          role="img"
          aria-label="An augmented N2 diagram of a coupled aerostructural wing problem"
        />
        {failed && <p className={styles.fallback}>The sample diagram could not be drawn here.</p>}
      </div>
      <figcaption className={styles.caption}>{caption}</figcaption>
    </figure>
  );
}
