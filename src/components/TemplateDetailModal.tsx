// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect } from "react";
import type { N2Template } from "mdo-n2";
import { elementTypeLabel } from "../utils/elementTypeLabels";

interface TemplateDetailModalProps {
  /** Null closes the modal. */
  template: N2Template | null;
  onClose: () => void;
  instanceCount?: number;
  badge?: string;
  inDiagram?: boolean;
  /** Every action for this type; the parent owns all behavior. */
  actions?: React.ReactNode;
}

function PortSection({ label, values, className }: { label: string; values: string[]; className: string }) {
  return (
    <div className="mb-3">
      <h4 className="mb-1 font-mono text-[10px] uppercase tracking-wide text-chrome-400">{label}</h4>
      {values.length === 0 ? (
        <p className="text-xs text-chrome-400">None</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {values.map((val) => (
            <span key={val} className={`rounded-full px-2 py-0.5 font-mono text-xs ${className}`}>
              {val}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The full view of one element type. Cards are a fixed height and show only
 * what fits, so this is where the complete port lists and every action live.
 */
export default function TemplateDetailModal({
  template,
  onClose,
  instanceCount,
  badge,
  inDiagram,
  actions,
}: TemplateDetailModalProps) {
  // Escape closes this modal rather than falling through to the page handler,
  // which would navigate away from the type editor entirely.
  useEffect(() => {
    if (!template) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [template, onClose]);

  if (!template) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      data-testid="template-detail-backdrop"
    >
      <div
        className="max-h-[80vh] w-[26rem] overflow-y-auto rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`${template.name} details`}
      >
        <h3 className="break-words text-lg font-semibold text-chrome-100" data-testid="template-detail-name">
          {template.name}
        </h3>

        <div className="mb-4 mt-1.5 flex flex-wrap items-center gap-1.5">
          <span
            className="rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300"
            data-testid="template-detail-type"
          >
            {elementTypeLabel(template.type)}
          </span>
          {badge && (
            <span
              data-testid="template-detail-badge"
              className="rounded-full border border-chrome-700 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-chrome-400"
            >
              {badge}
            </span>
          )}
          {inDiagram && (
            <span
              data-testid="template-detail-in-diagram"
              className="rounded-full bg-accent-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-accent-300"
            >
              In diagram
            </span>
          )}
          {instanceCount !== undefined && instanceCount > 0 && (
            <span className="text-xs text-chrome-400" data-testid="template-detail-instances">
              {instanceCount} {instanceCount === 1 ? "instance" : "instances"}
            </span>
          )}
        </div>

        <PortSection label="Inputs" values={template.inputs} className="bg-sky-500/15 text-sky-300" />
        <PortSection label="Outputs" values={template.outputs} className="bg-accent-500/15 text-accent-300" />

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-chrome-700 pt-4">
          {actions}
          <button
            onClick={onClose}
            className="ml-auto rounded-md px-3 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="template-detail-close"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
