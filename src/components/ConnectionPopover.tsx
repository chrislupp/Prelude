// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import type { N2Element } from "mdo-n2";

export interface PairConnection {
  outputName: string;
  inputName: string;
}

interface ConnectionPopoverProps {
  open: boolean;
  onClose: () => void;
  source: N2Element | null;
  target: N2Element | null;
  connections: PairConnection[];
  onAdd: (outputName: string, inputName: string) => void;
  onRemove: (outputName: string, inputName: string) => void;
  anchorX: number;
  anchorY: number;
}

type Side = "out" | "in";

interface PortGeom {
  x: number;
  y: number;
}

/**
 * Patch-bay connection editor: the source's outputs on the left, the target's
 * inputs on the right. Click an output then an input (either order) to wire
 * them; click a wired pair — or the wire itself — to disconnect. Variables
 * themselves are managed on the elements, not here.
 */
export default function ConnectionPopover({ open, onClose, source, target, connections, onAdd, onRemove, anchorX, anchorY }: ConnectionPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const bayRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const [pos, setPos] = useState({ x: anchorX, y: anchorY });
  const [selected, setSelected] = useState<{ side: Side; name: string } | null>(null);
  const [ports, setPorts] = useState<Record<string, PortGeom>>({});

  // Reset per editing session — keyed on ids, not object identity, because
  // every wiring commit clones the diagram and re-creates the elements
  useEffect(() => {
    if (!open) return;
    setSelected(null);
  }, [open, source?.id, target?.id]);

  // Keep the popover inside the viewport
  useLayoutEffect(() => {
    if (!open) return;
    const el = popoverRef.current;
    if (!el) {
      setPos({ x: anchorX, y: anchorY });
      return;
    }
    const margin = 8;
    const rect = el.getBoundingClientRect();
    const x = Math.min(anchorX, window.innerWidth - rect.width - margin);
    const y = Math.min(anchorY, window.innerHeight - rect.height - margin);
    setPos({ x: Math.max(margin, x), y: Math.max(margin, y) });
  }, [open, anchorX, anchorY, connections.length]);

  // Wires attach to the row ports, so their endpoints come from the DOM.
  // Runs every render; the equality guard keeps it from looping.
  useLayoutEffect(() => {
    const bay = bayRef.current;
    if (!open || !bay) return;
    const bayRect = bay.getBoundingClientRect();
    const next: Record<string, PortGeom> = {};
    for (const [key, el] of rowRefs.current) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      next[key] = {
        x: (key.startsWith("out:") ? r.right : r.left) - bayRect.left,
        y: r.top + r.height / 2 - bayRect.top,
      };
    }
    setPorts((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k] && prev[k].x === next[k].x && prev[k].y === next[k].y)) {
        return prev;
      }
      return next;
    });
  });

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: PointerEvent) => {
      const target = e.target as Node;
      // Ignore clicks on nodes React already unmounted — they'd misreport as
      // "outside" the popover
      if (!target.isConnected) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", handleClick);
    return () => document.removeEventListener("pointerdown", handleClick);
  }, [open, onClose]);

  if (!open || !source || !target) return null;

  // Wired legacy names may not exist on the element's lists — union them in
  // so every connection has visible endpoints.
  const outputs = [...new Set([...source.outputs, ...connections.map((c) => c.outputName)])];
  const inputs = [...new Set([...target.inputs, ...connections.map((c) => c.inputName)])];

  const isWired = (out: string, inp: string) => connections.some((c) => c.outputName === out && c.inputName === inp);
  const wireCount = (side: Side, name: string) =>
    connections.filter((c) => (side === "out" ? c.outputName === name : c.inputName === name)).length;

  const handleRowClick = (side: Side, name: string) => {
    if (!selected) {
      setSelected({ side, name });
      return;
    }
    if (selected.side === side) {
      // Same column: move (or clear) the armed row
      setSelected(selected.name === name ? null : { side, name });
      return;
    }
    const out = side === "out" ? name : selected.name;
    const inp = side === "in" ? name : selected.name;
    if (isWired(out, inp)) {
      onRemove(out, inp);
    } else {
      onAdd(out, inp);
    }
  };

  const rowClass = (side: Side, name: string) => {
    const armed = selected?.side === side && selected.name === name;
    const wired = wireCount(side, name) > 0;
    return [
      "flex w-full items-center gap-1.5 rounded-md px-2 py-1 font-mono text-xs",
      side === "out" ? "justify-end text-right" : "",
      armed ? "bg-accent-500/20 text-accent-200 ring-1 ring-accent-500" : wired ? "text-accent-300 hover:bg-chrome-800/70" : "text-chrome-200 hover:bg-chrome-800/70",
    ].join(" ");
  };

  const port = (side: Side, name: string) => {
    const wired = wireCount(side, name) > 0;
    const armed = selected?.side === side && selected.name === name;
    return (
      <span
        className={`h-2 w-2 shrink-0 rounded-full border ${
          wired || armed ? "border-accent-400 bg-accent-400" : "border-chrome-500 bg-transparent"
        }`}
      />
    );
  };

  const setRowRef = (key: string) => (el: HTMLElement | null) => {
    if (el) rowRefs.current.set(key, el);
    else rowRefs.current.delete(key);
  };

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 w-[26rem] rounded-xl border border-chrome-700 bg-chrome-900/95 p-3 shadow-2xl shadow-black/50 backdrop-blur"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (selected) setSelected(null);
          else onClose();
        }
      }}
      data-testid="connection-popover"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="truncate text-sm font-semibold text-chrome-100" data-testid="connection-popover-title">
          {source.name}
          <span className="mx-1.5 text-accent-400">→</span>
          {target.name}
        </p>
        <button
          onClick={onClose}
          aria-label="Close"
          className="rounded p-0.5 text-chrome-400 hover:bg-chrome-800 hover:text-chrome-200"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <div ref={bayRef} className="relative">
        <div className="grid grid-cols-2 gap-x-16">
          <div>
            <p className="mb-1 text-right text-[11px] font-medium uppercase tracking-wide text-chrome-400">Outputs</p>
            <div className="flex flex-col gap-0.5" data-testid="output-list">
              {outputs.map((name) => (
                <button
                  key={name}
                  type="button"
                  ref={setRowRef(`out:${name}`)}
                  onClick={() => handleRowClick("out", name)}
                  className={rowClass("out", name)}
                  data-testid={`output-item-${name}`}
                >
                  <span className="truncate">{name}</span>
                  {port("out", name)}
                </button>
              ))}
              {outputs.length === 0 && <p className="px-2 py-1 text-right text-xs text-chrome-500">No outputs.</p>}
            </div>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-chrome-400">Inputs</p>
            <div className="flex flex-col gap-0.5" data-testid="input-list">
              {inputs.map((name) => (
                <button
                  key={name}
                  type="button"
                  ref={setRowRef(`in:${name}`)}
                  onClick={() => handleRowClick("in", name)}
                  className={rowClass("in", name)}
                  data-testid={`input-item-${name}`}
                >
                  {port("in", name)}
                  <span className="truncate">{name}</span>
                </button>
              ))}
              {inputs.length === 0 && <p className="px-2 py-1 text-xs text-chrome-500">No inputs.</p>}
            </div>
          </div>
        </div>

        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {connections.map((c) => {
            const from = ports[`out:${c.outputName}`];
            const to = ports[`in:${c.inputName}`];
            if (!from || !to) return null;
            const bend = Math.max(24, (to.x - from.x) / 2);
            const d = `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
            return (
              <g key={`${c.outputName}→${c.inputName}`} className="group">
                <path d={d} fill="none" className="stroke-accent-400 group-hover:stroke-red-400" strokeWidth={1.5} />
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={10}
                  className="pointer-events-auto cursor-pointer"
                  onClick={() => onRemove(c.outputName, c.inputName)}
                  data-testid={`wire-${c.outputName}-${c.inputName}`}
                >
                  <title>{`Remove ${c.outputName} → ${c.inputName}`}</title>
                </path>
              </g>
            );
          })}
        </svg>
      </div>

      <p className="mt-2 text-[11px] text-chrome-400">
        {selected
          ? `Wiring ${selected.name} — click an ${selected.side === "out" ? "input" : "output"} to connect · Esc to cancel`
          : "Click an output, then an input to wire them · click a wire to remove it"}
      </p>
    </div>
  );
}
