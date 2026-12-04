// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { N2Template } from "mdo-n2";
import { elementTypeLabel } from "../utils/elementTypeLabels";

/** The full-height action button on one edge of a card. */
export interface CardArrow {
  /** Which edge the rail sits on; a left rail reads as destructive. */
  side: "left" | "right";
  /** "trash" for a delete; the arrow points the way the type is moving. */
  variant?: "arrow" | "trash";
  label: string;
  onClick: () => void;
  testId: string;
}

interface TemplateCardProps {
  template: N2Template;
  /** Opens the detail modal, or selects the card where a pane shows the type. */
  onOpen: () => void;
  /** Accessible name for the card body; defaults to showing details. */
  openLabel?: string;
  /** Draws the card as the current selection. */
  selected?: boolean;
  /** Diagram cards only: how many elements are linked to this type. */
  instanceCount?: number;
  /** Built-in cards only, e.g. "Read-only". */
  badge?: string;
  arrow?: CardArrow;
  /** Flashes the card that was just added to the diagram. */
  isNew?: boolean;
}

/**
 * Ports shown per direction before the rest collapse into a "+N" chip. Cards
 * are a fixed height so the arrow rails all match, which means the port lines
 * cannot grow — a count is honest about what is hidden, and the detail modal
 * has the full list.
 */
const MAX_CHIPS = 3;

function PortLine({ label, values, className }: { label: string; values: string[]; className: string }) {
  const shown = values.slice(0, MAX_CHIPS);
  const hidden = values.length - shown.length;
  return (
    <div className="flex items-center gap-1.5 overflow-hidden">
      <span className="w-7 shrink-0 label-section text-chrome-400">
        {label}
      </span>
      {values.length === 0 ? (
        <span className="font-mono text-[11px] text-chrome-400">—</span>
      ) : (
        <>
          {shown.map((val) => (
            <span
              key={val}
              className={`max-w-[7rem] shrink-0 truncate rounded-full px-2 py-0.5 font-mono text-[11px] ${className}`}
            >
              {val}
            </span>
          ))}
          {hidden > 0 && (
            <span
              data-testid={`template-card-more-${label.toLowerCase()}`}
              title={values.slice(MAX_CHIPS).join(", ")}
              className="shrink-0 rounded-full px-1 py-0.5 font-mono text-[11px] text-chrome-400"
            >
              +{hidden}
            </span>
          )}
        </>
      )}
    </div>
  );
}

function ArrowRail({ arrow }: { arrow: CardArrow }) {
  const pointsLeft = arrow.side === "left";
  return (
    <button
      type="button"
      onClick={arrow.onClick}
      title={arrow.label}
      aria-label={arrow.label}
      data-testid={arrow.testId}
      className={`flex w-10 shrink-0 items-center justify-center self-stretch text-chrome-400 transition-colors ${
        pointsLeft
          ? "border-r border-chrome-700 hover:bg-error-500/15 hover:text-error-400"
          : "border-l border-chrome-700 hover:bg-accent-500/15 hover:text-accent-300"
      }`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-4 w-4"
      >
        {arrow.variant === "trash" ? (
          <>
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <line x1="10" y1="11" x2="10" y2="17" />
            <line x1="14" y1="11" x2="14" y2="17" />
          </>
        ) : (
          <>
            <line x1={pointsLeft ? 19 : 5} y1="12" x2={pointsLeft ? 5 : 19} y2="12" />
            <polyline points={pointsLeft ? "12 5 5 12 12 19" : "12 5 19 12 12 19"} />
          </>
        )}
      </svg>
    </button>
  );
}

/**
 * One element type at a glance, in a card of fixed height so every arrow rail
 * is the same size. Anything that does not fit — the rest of the ports, the
 * secondary actions — lives in the detail modal the card body opens.
 */
export default function TemplateCard({
  template,
  onOpen,
  openLabel,
  selected,
  instanceCount,
  badge,
  arrow,
  isNew,
}: TemplateCardProps) {
  // A type with no ports — every built-in optimizer — has nothing for the two
  // port lines to say, so its card drops them rather than printing two dashes.
  const hasPorts = template.inputs.length + template.outputs.length > 0;
  const border = selected
    ? "border-accent-500 ring-1 ring-accent-500/40"
    : isNew
      ? "border-accent-500 ring-1 ring-accent-500/40"
      : "border-chrome-700";
  return (
    <div
      data-testid="template-card"
      data-template-id={template.id}
      data-new={isNew ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      className={`${hasPorts ? "mb-3 h-24" : "mb-1.5 h-10"} flex overflow-hidden rounded-xl border bg-chrome-900 transition-colors ${border}`}
    >
      {arrow?.side === "left" && <ArrowRail arrow={arrow} />}

      <button
        type="button"
        onClick={onOpen}
        aria-label={openLabel ?? `Show details for ${template.name}`}
        title={openLabel ?? `Show details for ${template.name}`}
        aria-pressed={selected === undefined ? undefined : selected}
        data-testid="template-card-open"
        className={`flex min-w-0 flex-1 flex-col justify-center gap-1 px-3 text-left transition-colors ${
          selected ? "bg-accent-500/10" : "hover:bg-chrome-800/40"
        }`}
      >
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-chrome-100" data-testid="template-card-name">
            {template.name}
          </h3>
          {instanceCount !== undefined && instanceCount > 0 && (
            <span
              data-testid="template-card-instances"
              title={`Used by ${instanceCount} ${instanceCount === 1 ? "element" : "elements"}`}
              className="shrink-0 rounded bg-accent-500/15 px-1.5 py-0.5 font-mono text-[10px] text-accent-300"
            >
              ×{instanceCount}
            </span>
          )}
          {/* A small lock rather than a word: on a list of built-ins the same
              pill on every card was the loudest thing in it. */}
          {badge && (
            <span data-testid="template-card-badge" title={badge} className="shrink-0 text-chrome-400">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="h-3.5 w-3.5"
              >
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              <span className="sr-only">{badge}</span>
            </span>
          )}
          <span
            className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 label-badge text-chrome-300"
            data-testid="template-card-type"
          >
            {elementTypeLabel(template.type)}
          </span>
        </div>

        {hasPorts && (
          <>
            <PortLine label="In" values={template.inputs} className="bg-chrome-800 text-chrome-200" />
            <PortLine label="Out" values={template.outputs} className="bg-accent-500/15 text-accent-300" />
          </>
        )}
      </button>

      {arrow?.side === "right" && <ArrowRail arrow={arrow} />}
    </div>
  );
}
