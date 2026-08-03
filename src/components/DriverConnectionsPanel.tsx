// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import type { N2Element } from "mdo-n2";

/**
 * Drivers and solvers don't map an output to an input — they drive (or receive
 * feedback of) a variable that lives on another element, so their connections
 * carry a single variable name on both sides (outputName === inputName).
 */
export function isDriverLike(el: N2Element | null): boolean {
  return el?.type === "driver" || el?.type === "solver";
}

/** A variable qualified by the element it lives on. */
interface NamespacedVar {
  elementId: string;
  variable: string;
}

interface DriverConnectionsPanelProps {
  open: boolean;
  onClose: () => void;
  driver: N2Element | null;
  /** Candidate counterpart elements (visible non-container, non-driver leaves) */
  elements: N2Element[];
  /** Same-name connections feeding back into the driver: element output → driver */
  incoming: NamespacedVar[];
  onConnect: (sourceId: string, targetId: string, name: string) => void;
  onDisconnect: (sourceId: string, targetId: string, name: string) => void;
  anchorX: number;
  anchorY: number;
}

interface VarRowProps {
  id: string;
  variable: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}

function VarRow({ id, variable, checked, onToggle }: VarRowProps) {
  return (
    <label
      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 hover:bg-chrome-800/70"
      data-testid={`var-row-${id}.${variable}`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
        className="h-3.5 w-3.5 shrink-0 accent-accent-500"
      />
      <span className="truncate font-mono text-sm">
        <span className="text-chrome-400">{id}.</span>
        <span className={checked ? "text-accent-300" : "text-chrome-200"}>{variable}</span>
      </span>
    </label>
  );
}

interface SectionProps {
  title: string;
  emptyHint: string;
  items: (NamespacedVar & { checked: boolean })[];
  filter: string;
  onToggle: (item: NamespacedVar, checked: boolean) => void;
  testId: string;
}

function Section({ title, emptyHint, items, filter, onToggle, testId }: SectionProps) {
  const q = filter.trim().toLowerCase();
  const visible = q === "" ? items : items.filter((i) => `${i.elementId}.${i.variable}`.toLowerCase().includes(q));
  return (
    <div className="mt-2" data-testid={testId}>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-chrome-400">{title}</p>
      {visible.length === 0 ? (
        <p className="px-2 py-1 text-xs text-chrome-500">{q === "" ? emptyHint : "No matches."}</p>
      ) : (
        <div className="max-h-44 overflow-y-auto">
          {visible.map((item) => (
            <VarRow
              key={`${item.elementId}.${item.variable}`}
              id={item.elementId}
              variable={item.variable}
              checked={item.checked}
              onToggle={(checked) => onToggle(item, checked)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Click a driver (or solver) in connections mode to manage its couplings by
 * variable: check the namespaced variables it drives, and — for optimizers —
 * the objectives/constraints that feed back into it.
 */
export default function DriverConnectionsPanel({ open, onClose, driver, elements, incoming, onConnect, onDisconnect, anchorX, anchorY }: DriverConnectionsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState("");
  const [pos, setPos] = useState({ x: anchorX, y: anchorY });

  useEffect(() => {
    if (open) setFilter("");
  }, [open]);

  // Keep the panel inside the viewport
  useLayoutEffect(() => {
    if (!open) return;
    const el = panelRef.current;
    if (!el) {
      setPos({ x: anchorX, y: anchorY });
      return;
    }
    const margin = 8;
    const rect = el.getBoundingClientRect();
    const x = Math.min(anchorX, window.innerWidth - rect.width - margin);
    const y = Math.min(anchorY, window.innerHeight - rect.height - margin);
    setPos({ x: Math.max(margin, x), y: Math.max(margin, y) });
  }, [open, anchorX, anchorY]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!target.isConnected) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", handleClick);
    return () => document.removeEventListener("pointerdown", handleClick);
  }, [open, onClose]);

  if (!open || !driver) return null;

  const driven = new Set(
    driver.conn.filter((c) => c.outputName === c.inputName).map((c) => `${c.targetElementId}.${c.outputName}`),
  );
  const drivenItems = elements.flatMap((el) =>
    el.inputs.map((variable) => ({ elementId: el.id, variable, checked: driven.has(`${el.id}.${variable}`) })),
  );

  const fedBack = new Set(incoming.map((c) => `${c.elementId}.${c.variable}`));
  const feedbackItems = elements.flatMap((el) =>
    el.outputs.map((variable) => ({ elementId: el.id, variable, checked: fedBack.has(`${el.id}.${variable}`) })),
  );

  const isOptimizer = driver.type === "driver";

  return (
    <div
      ref={panelRef}
      className="fixed z-50 w-80 rounded-xl border border-chrome-700 bg-chrome-900/95 p-3 shadow-2xl shadow-black/50 backdrop-blur"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      data-testid="driver-connections-panel"
    >
      <div className="mb-1 flex items-center justify-between">
        <p className="truncate text-sm font-semibold text-chrome-100" data-testid="driver-panel-title">
          {driver.name}
          <span className="ml-1.5 text-[10px] font-medium uppercase tracking-wide text-chrome-400">{driver.type}</span>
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
      <input
        type="text"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter variables"
        className="w-full rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
        data-testid="driver-panel-filter"
      />
      <Section
        title={isOptimizer ? "Design variables (driven)" : "Driven variables"}
        emptyHint="No inputs on other elements to drive."
        items={drivenItems}
        filter={filter}
        onToggle={(item, checked) =>
          checked ? onConnect(driver.id, item.elementId, item.variable) : onDisconnect(driver.id, item.elementId, item.variable)
        }
        testId="driven-section"
      />
      <Section
        title={isOptimizer ? "Objectives & constraints (feedback)" : "Feedback"}
        emptyHint="No outputs on other elements to feed back."
        items={feedbackItems}
        filter={filter}
        onToggle={(item, checked) =>
          checked ? onConnect(item.elementId, driver.id, item.variable) : onDisconnect(item.elementId, driver.id, item.variable)
        }
        testId="feedback-section"
      />
      <p className="mt-2 text-[11px] text-chrome-400">Check a variable to connect it · Esc to close</p>
    </div>
  );
}
