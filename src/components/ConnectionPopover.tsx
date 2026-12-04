// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import type { N2Element } from "mdo-n2";
import { isDriverLike } from "../utils/elementTree";
import { formatKey } from "../utils/shortcuts";

export { isDriverLike };

export interface PairConnection {
  outputName: string;
  inputName: string;
}

/**
 * Row key for the driver's side of the patch bay, which is one port rather than
 * a variable list. The NUL puts it beyond the reach of any variable name, and
 * stays written as an escape: a raw one would make this file binary to git.
 */
const DRIVER_PORT = "\u0000driver";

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
  /**
   * Which way the popover opens from the anchor. A cell's two elements sit on
   * the diagonal — left of and below a cell above it, right of and above a
   * cell below it — so opening away from them keeps both in view while their
   * wiring is edited. Defaults to down and right, for anchors that are not a
   * cell under the pointer.
   */
  placement?: PopoverPlacement;
}

export type PopoverPlacement = "below-right" | "above-right" | "below-left";

/** Gap between the anchor and the popover's nearest corner. */
const PLACEMENT_OFFSET = 12;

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
 *
 * When one side is a driver or solver it has no variables of its own to pair
 * with, so its column collapses to a single port and only the other element's
 * candidates are listed. One click on a candidate couples it by name.
 */
export default function ConnectionPopover({ open, onClose, source, target, connections, onAdd, onRemove, anchorX, anchorY, placement = "below-right" }: ConnectionPopoverProps) {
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
    const preferredX =
      placement === "below-left" ? anchorX - rect.width - PLACEMENT_OFFSET : placement === "above-right" ? anchorX + PLACEMENT_OFFSET : anchorX;
    const preferredY =
      placement === "above-right" ? anchorY - rect.height - PLACEMENT_OFFSET : placement === "below-left" ? anchorY + PLACEMENT_OFFSET : anchorY;
    const x = Math.min(preferredX, window.innerWidth - rect.width - margin);
    const y = Math.min(preferredY, window.innerHeight - rect.height - margin);
    setPos({ x: Math.max(margin, x), y: Math.max(margin, y) });
  }, [open, anchorX, anchorY, placement, connections.length]);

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

  // Which column, if either, belongs to a driver. Two of them have nothing to
  // couple by name, and the matrix opens no cell for that pair, so it simply
  // falls through to pair mode.
  const driverSide: Side | null =
    isDriverLike(source) === isDriverLike(target) ? null : isDriverLike(source) ? "out" : "in";

  // Wired legacy names may not exist on the element's lists — union them in
  // so every connection has visible endpoints.
  const outputs = driverSide === "out" ? [] : [...new Set([...source.outputs, ...connections.map((c) => c.outputName)])];
  const inputs = driverSide === "in" ? [] : [...new Set([...target.inputs, ...connections.map((c) => c.inputName)])];

  // Those unioned-in names are the ones the element doesn't declare. They are
  // marked, so whoever came here from the Problems panel sees what it meant.
  const undeclaredOut = outputs.filter((n) => !source.outputs.includes(n));
  const undeclaredIn = inputs.filter((n) => !target.inputs.includes(n));
  const isUndeclared = (side: Side, name: string) => (side === "out" ? undeclaredOut : undeclaredIn).includes(name);
  const undeclaredNote = [
    undeclaredOut.length > 0 &&
      `${undeclaredOut.join(", ")} ${undeclaredOut.length === 1 ? "isn't declared as an output" : "aren't declared as outputs"} of ${source.name}`,
    undeclaredIn.length > 0 &&
      `${undeclaredIn.join(", ")} ${undeclaredIn.length === 1 ? "isn't declared as an input" : "aren't declared as inputs"} of ${target.name}`,
  ].filter(Boolean);

  const isWired = (out: string, inp: string) => connections.some((c) => c.outputName === out && c.inputName === inp);
  // In driver mode the element side is whichever column the driver isn't, and
  // this same expression already reads that side's name off the connection.
  const wireCount = (side: Side, name: string) =>
    name === DRIVER_PORT
      ? connections.length
      : connections.filter((c) => (side === "out" ? c.outputName === name : c.inputName === name)).length;

  // What clicking a variable will do. An undeclared one says so instead,
  // since that is what the Problems panel sent you here to see.
  const rowTitle = (side: Side, name: string) => {
    if (isUndeclared(side, name)) return `Not declared as ${side === "out" ? "an output" : "an input"} of ${(side === "out" ? source : target).name}`;
    if (driverSide) {
      const driver = (driverSide === "out" ? source : target).name;
      return wireCount(side, name) > 0 ? `Uncouple ${name} from ${driver}` : `Couple ${name} with ${driver}`;
    }
    return side === "out" ? `Wire ${name} to an input of ${target.name}` : `Wire an output of ${source.name} to ${name}`;
  };

  // One click couples the variable to the driver by name. An existing coupling
  // is removed with the names it was stored under, so a legacy mismatched pair
  // still clears instead of leaving a stale wire behind.
  const handleDriverVarClick = (name: string) => {
    const wired = connections.filter((c) => (driverSide === "out" ? c.inputName : c.outputName) === name);
    if (wired.length > 0) {
      for (const c of wired) onRemove(c.outputName, c.inputName);
      return;
    }
    onAdd(name, name);
  };

  const handleRowClick = (side: Side, name: string) => {
    if (driverSide) {
      handleDriverVarClick(name);
      return;
    }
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
      armed
        ? "bg-accent-500/20 text-accent-300 ring-1 ring-accent-500"
        : isUndeclared(side, name)
          ? "text-error-400 hover:bg-chrome-800/70"
          : wired
            ? "text-accent-300 hover:bg-chrome-800/70"
            : "text-chrome-200 hover:bg-chrome-800/70",
    ].join(" ");
  };

  const port = (side: Side, name: string) => {
    const wired = wireCount(side, name) > 0;
    const armed = selected?.side === side && selected.name === name;
    return (
      <span
        className={`h-2 w-2 shrink-0 rounded-full border ${
          wired || armed ? "border-accent-400 bg-accent-400" : "border-chrome-400 bg-transparent"
        }`}
      />
    );
  };

  const setRowRef = (key: string) => (el: HTMLElement | null) => {
    if (el) rowRefs.current.set(key, el);
    else rowRefs.current.delete(key);
  };

  // The driver's whole column: one static port every wire lands on.
  const driverRow = (side: Side) => {
    const el = side === "out" ? source : target;
    return (
      <div
        ref={setRowRef(`${side}:${DRIVER_PORT}`)}
        className={`flex w-full items-center gap-1.5 rounded-md border border-dashed border-chrome-700 px-2 py-1 text-xs ${
          side === "out" ? "justify-end text-right" : ""
        } ${connections.length > 0 ? "text-accent-300" : "text-chrome-300"}`}
        data-testid="driver-port"
      >
        {side === "in" && port(side, DRIVER_PORT)}
        <span className="truncate font-medium">{el.name}</span>
        {side === "out" && port(side, DRIVER_PORT)}
      </div>
    );
  };

  const columnTitle = (side: Side) => {
    if (driverSide !== side) return side === "out" ? "Outputs" : "Inputs";
    return (side === "out" ? source : target).type === "solver" ? "Solver" : "Driver";
  };

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 w-[26rem] rounded-xl border border-chrome-700 bg-chrome-900 p-3 shadow-float "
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
          title={`Close the connection editor (${formatKey("escape")})`}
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
            <p className="mb-1 text-right text-[11px] font-medium uppercase tracking-wide text-chrome-400">{columnTitle("out")}</p>
            <div className="flex flex-col gap-0.5" data-testid="output-list">
              {driverSide === "out" && driverRow("out")}
              {outputs.map((name) => (
                <button
                  key={name}
                  type="button"
                  ref={setRowRef(`out:${name}`)}
                  onClick={() => handleRowClick("out", name)}
                  className={rowClass("out", name)}
                  title={rowTitle("out", name)}
                  data-undeclared={isUndeclared("out", name) || undefined}
                  data-testid={`output-item-${name}`}
                >
                  <span className="truncate">{name}</span>
                  {port("out", name)}
                </button>
              ))}
              {driverSide !== "out" && outputs.length === 0 && (
                <p className="px-2 py-1 text-right text-xs text-chrome-400">No outputs.</p>
              )}
            </div>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-chrome-400">{columnTitle("in")}</p>
            <div className="flex flex-col gap-0.5" data-testid="input-list">
              {driverSide === "in" && driverRow("in")}
              {inputs.map((name) => (
                <button
                  key={name}
                  type="button"
                  ref={setRowRef(`in:${name}`)}
                  onClick={() => handleRowClick("in", name)}
                  className={rowClass("in", name)}
                  title={rowTitle("in", name)}
                  data-undeclared={isUndeclared("in", name) || undefined}
                  data-testid={`input-item-${name}`}
                >
                  {port("in", name)}
                  <span className="truncate">{name}</span>
                </button>
              ))}
              {driverSide !== "in" && inputs.length === 0 && <p className="px-2 py-1 text-xs text-chrome-400">No inputs.</p>}
            </div>
          </div>
        </div>

        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {connections.map((c) => {
            const from = ports[driverSide === "out" ? `out:${DRIVER_PORT}` : `out:${c.outputName}`];
            const to = ports[driverSide === "in" ? `in:${DRIVER_PORT}` : `in:${c.inputName}`];
            if (!from || !to) return null;
            const bend = Math.max(24, (to.x - from.x) / 2);
            const d = `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
            return (
              <g key={`${c.outputName}→${c.inputName}`} className="group">
                <path d={d} fill="none" className="stroke-accent-400 group-hover:stroke-error-400" strokeWidth={1.5} />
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

      {undeclaredNote.length > 0 && (
        <p className="mt-2 text-[11px] text-error-400" data-testid="undeclared-note">
          {undeclaredNote.join("; ")}. Click its wire to remove it, or add it on the element.
        </p>
      )}
      {/* Status, not instructions: the popover says what is in progress and
          leaves how to use it to the wires themselves. */}
      {selected && !driverSide && (
        <p className="mt-2 text-[11px] text-chrome-300" data-testid="wiring-status">
          Wiring <span className="font-mono text-accent-300">{selected.name}</span>
        </p>
      )}
    </div>
  );
}
