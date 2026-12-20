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

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import type { ConnectionDraftController, ConnectionDraftCommand, ConnectionSide as Side } from "../application/connectionDraft";
import { DRIVER_PORT } from "../application/connectionDraft";
import { useDraftSnapshot } from "../context/EditorDraftContext";
import { useNativeEditorForm } from "../hooks/useNativeEditorForms";
import { isDriverLike } from "../utils/elementTree";
import { formatKey } from "../utils/shortcuts";
import { placeInView } from "../utils/uncovered";

export { isDriverLike };
export type { PairConnection } from "../application/connectionDraft";

interface ConnectionPopoverProps {
  /**
   * The connection draft this popover presents. The same controller drives
   * the native patch bay on a phone, so both wire through one authority; while
   * the native one is showing, this renders nothing.
   */
  controller: ConnectionDraftController;
  onClose: () => void;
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
export default function ConnectionPopover({ controller, onClose, anchorX, anchorY, placement = "below-right" }: ConnectionPopoverProps) {
  const state = useDraftSnapshot(controller);
  const nativeActive = useNativeEditorForm("connection", state, onClose);
  const { open, source, target, connections, selected, driverSide } = state;
  const send = (command: ConnectionDraftCommand) => controller.dispatch(controller.intent(command));
  const close = () => { send({ kind: "cancel" }); onClose(); };
  const onRemove = (outputName: string, inputName: string) => send({ kind: "removePair", outputName, inputName });
  const popoverRef = useRef<HTMLDivElement>(null);
  const bayRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  const [pos, setPos] = useState({ x: anchorX, y: anchorY });
  const [ports, setPorts] = useState<Record<string, PortGeom>>({});

  // Keep the popover inside the viewport
  useLayoutEffect(() => {
    if (!open || nativeActive) return;
    const el = popoverRef.current;
    if (!el) {
      setPos({ x: anchorX, y: anchorY });
      return;
    }
    const rect = el.getBoundingClientRect();
    const preferredX =
      placement === "below-left" ? anchorX - rect.width - PLACEMENT_OFFSET : placement === "above-right" ? anchorX + PLACEMENT_OFFSET : anchorX;
    const preferredY =
      placement === "above-right" ? anchorY - rect.height - PLACEMENT_OFFSET : placement === "below-left" ? anchorY + PLACEMENT_OFFSET : anchorY;
    // Held 8px inside the window, and clear of the toolbar's strip where it
    // stands in one along an edge (iPhone Duo)
    setPos(placeInView(preferredX, preferredY, rect.width, rect.height));
  }, [open, nativeActive, anchorX, anchorY, placement, connections.length]);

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

  useEffect(() => {
    if (!open || nativeActive) return;
    const panel = popoverRef.current;
    (bayRef.current?.querySelector("button") ?? panel?.querySelector("button"))?.focus({ preventScroll: true });
  }, [open, nativeActive, state.draftId]);

  // Close on outside click
  useEffect(() => {
    if (!open || nativeActive) return;
    const handleClick = (e: PointerEvent) => {
      const target = e.target as Node;
      // Ignore clicks on nodes React already unmounted — they'd misreport as
      // "outside" the popover
      if (!target.isConnected) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        close();
      }
    };
    document.addEventListener("pointerdown", handleClick);
    return () => document.removeEventListener("pointerdown", handleClick);
  }, [open, nativeActive, onClose, controller]);

  if (nativeActive || !open || !source || !target) return null;

  const outputs = state.outputs.map(p => p.name);
  const inputs = state.inputs.map(p => p.name);
  const undeclaredOut = state.outputs.filter(p => p.undeclared).map(p => p.name);
  const undeclaredIn = state.inputs.filter(p => p.undeclared).map(p => p.name);
  const isUndeclared = (side: Side, name: string) => (side === "out" ? state.outputs : state.inputs).some(p => p.name === name && p.undeclared);
  const undeclaredNote = [
    undeclaredOut.length > 0 &&
      `${undeclaredOut.join(", ")} ${undeclaredOut.length === 1 ? "isn't declared as an output" : "aren't declared as outputs"} of ${source.name}`,
    undeclaredIn.length > 0 &&
      `${undeclaredIn.join(", ")} ${undeclaredIn.length === 1 ? "isn't declared as an input" : "aren't declared as inputs"} of ${target.name}`,
  ].filter(Boolean);

  const wireCount = (side: Side, name: string) => name === DRIVER_PORT ? connections.length :
    (side === "out" ? state.outputs : state.inputs).find(p => p.name === name)?.wireCount ?? 0;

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

  const handleRowClick = (side: Side, name: string) => send({ kind: "selectPort", side, name });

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
      role="dialog" aria-label={`Connect ${source.name} to ${target.name}`}
      className="fixed z-50 max-h-[calc(100dvh-1rem)] overflow-y-auto w-[26rem] max-w-[calc(100vw-var(--strip-left,0px)-var(--strip-right,0px)-1rem)] rounded-xl bg-chrome-900 p-3 shadow-float"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          const result = send({ kind: "escape" });
          if (!result.state.open) onClose();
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
          onClick={close}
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
            <p className="mb-1 text-right label-section text-chrome-400">{columnTitle("out")}</p>
            <div className="flex flex-col gap-0.5" data-testid="output-list">
              {driverSide === "out" && driverRow("out")}
              {outputs.map((name) => (
                <button
                  key={name}
                  type="button"
                  ref={setRowRef(`out:${name}`)}
                  onClick={() => handleRowClick("out", name)}
                  className={rowClass("out", name)}
                  aria-label={`Output ${name} of ${source.name}`}
                  aria-pressed={selected?.side === "out" && selected.name === name}
                  title={rowTitle("out", name)}
                  aria-describedby={isUndeclared("out", name) ? "undeclared-note" : undefined}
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
            <p className="mb-1 label-section text-chrome-400">{columnTitle("in")}</p>
            <div className="flex flex-col gap-0.5" data-testid="input-list">
              {driverSide === "in" && driverRow("in")}
              {inputs.map((name) => (
                <button
                  key={name}
                  type="button"
                  ref={setRowRef(`in:${name}`)}
                  onClick={() => handleRowClick("in", name)}
                  className={rowClass("in", name)}
                  aria-label={`Input ${name} of ${target.name}`}
                  aria-pressed={selected?.side === "in" && selected.name === name}
                  title={rowTitle("in", name)}
                  aria-describedby={isUndeclared("in", name) ? "undeclared-note" : undefined}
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

      {/* Only once the diagram has changed under an open editor: the draft
          no longer speaks for it, and says so instead of wiring into it. */}
      {state.fieldErrors.port && <p role="alert" className="mt-2 text-xs text-error-400">{state.fieldErrors.port}</p>}
      {state.fieldErrors.document && (
        <p role="alert" className="mt-2 text-[11px] text-error-400" data-testid="connection-stale">
          {state.fieldErrors.document}
        </p>
      )}
      {undeclaredNote.length > 0 && (
        <p className="mt-2 text-[11px] text-error-400" id="undeclared-note" role="status" data-testid="undeclared-note">
          {undeclaredNote.join("; ")}. {driverSide ? "Select the variable to remove its wire" : "Select both ends of a wire to remove it"}, or declare the variable on the element.
        </p>
      )}
      {/* Status, not instructions: the popover says what is in progress and
          leaves how to use it to the wires themselves. */}
      {selected && !driverSide && (
        <p className="mt-2 text-[11px] text-chrome-300" role="status" data-testid="wiring-status">
          Wiring <span className="font-mono text-accent-300">{selected.name}</span>
        </p>
      )}
    </div>
  );
}
