import type { N2Template } from "mdo-n2";
import { elementTypeLabel } from "../utils/elementTypeLabels";

/** The rail button that moves a type between the two columns. */
export interface CardArrow {
  /** "right" adds to the diagram, "left" removes from it. */
  side: "left" | "right";
  label: string;
  onClick: () => void;
  testId: string;
}

interface TemplateCardProps {
  template: N2Template;
  /** Diagram cards only: how many elements are linked to this type. */
  instanceCount?: number;
  /** Built-in cards only, e.g. "Read-only". */
  badge?: string;
  /** Library cards only: the diagram already holds a copy of this type. */
  inDiagram?: boolean;
  arrow?: CardArrow;
  /** Secondary buttons in the card footer; the parent owns all behavior. */
  actions?: React.ReactNode;
  /** Flashes the card that was just added to the diagram. */
  isNew?: boolean;
}

function PortChips({ label, values, className }: { label: string; values: string[]; className: string }) {
  if (values.length === 0) return null;
  return (
    <div className="mt-1.5 flex items-baseline gap-2">
      <span className="w-7 shrink-0 font-mono text-[10px] uppercase tracking-wide text-chrome-400">
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap gap-1">
        {values.map((val) => (
          <span key={val} className={`max-w-full truncate rounded-full px-2 py-0.5 font-mono text-[11px] ${className}`}>
            {val}
          </span>
        ))}
      </div>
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
          ? "border-r border-chrome-700 hover:bg-red-500/15 hover:text-red-400"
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
        <line x1={pointsLeft ? 19 : 5} y1="12" x2={pointsLeft ? 5 : 19} y2="12" />
        <polyline points={pointsLeft ? "12 5 5 12 12 19" : "12 5 19 12 12 19"} />
      </svg>
    </button>
  );
}

/**
 * One element type, shown in full: name, ports, and actions are always visible.
 * The arrow rail on the card's edge moves it between the Available and In This
 * Diagram columns, pointing the way it will travel.
 */
export default function TemplateCard({
  template,
  instanceCount,
  badge,
  inDiagram,
  arrow,
  actions,
  isNew,
}: TemplateCardProps) {
  return (
    <div
      data-testid="template-card"
      data-template-id={template.id}
      data-new={isNew ? "true" : undefined}
      className={`mb-3 flex overflow-hidden rounded-xl border bg-chrome-900 shadow-lg shadow-black/20 transition-colors ${
        isNew ? "border-accent-500 ring-1 ring-accent-500/40" : "border-chrome-700"
      }`}
    >
      {arrow?.side === "left" && <ArrowRail arrow={arrow} />}

      <div className="min-w-0 flex-1 p-3">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate font-medium text-chrome-100" data-testid="template-card-name">
            {template.name}
          </h3>
          {inDiagram && (
            <span
              data-testid="template-card-in-diagram"
              title="This diagram already has a copy of this type"
              className="shrink-0 rounded-full bg-accent-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-accent-300"
            >
              In diagram
            </span>
          )}
          {badge && (
            <span
              data-testid="template-card-badge"
              className="shrink-0 rounded-full border border-chrome-700 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-chrome-400"
            >
              {badge}
            </span>
          )}
          <span
            className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300"
            data-testid="template-card-type"
          >
            {elementTypeLabel(template.type)}
          </span>
        </div>

        {instanceCount !== undefined && instanceCount > 0 && (
          <p className="mt-0.5 text-xs text-chrome-400" data-testid="template-card-instances">
            {instanceCount} {instanceCount === 1 ? "instance" : "instances"}
          </p>
        )}

        <PortChips label="In" values={template.inputs} className="bg-sky-500/15 text-sky-300" />
        <PortChips label="Out" values={template.outputs} className="bg-accent-500/15 text-accent-300" />
        {template.inputs.length === 0 && template.outputs.length === 0 && (
          <p className="mt-1.5 text-xs text-chrome-400">No inputs or outputs</p>
        )}

        {actions && (
          <div className="mt-2.5 flex flex-wrap gap-1 border-t border-chrome-700 pt-2">{actions}</div>
        )}
      </div>

      {arrow?.side === "right" && <ArrowRail arrow={arrow} />}
    </div>
  );
}
