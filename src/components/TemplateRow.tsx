import type { N2Template } from "mdo-n2";
import { elementTypeLabel } from "../utils/elementTypeLabels";

interface TemplateRowProps {
  template: N2Template;
  expanded: boolean;
  onToggle: (id: string) => void;
  /**
   * Identifies this row when the same template id can appear in more than one
   * column — a library type and the diagram type made from it slug alike.
   * Defaults to the template id.
   */
  rowId?: string;
  /** Diagram rows only: how many elements are linked to this type. */
  instanceCount?: number;
  /** Built-in rows only, e.g. "Read-only". */
  badge?: string;
  /** Library rows only: the diagram already holds a copy of this type. */
  inDiagram?: boolean;
  /** Buttons for the expanded panel; the parent owns all behavior. */
  actions: React.ReactNode;
  /** Flashes the row that was just added to the diagram. */
  isNew?: boolean;
}

function PortChips({ label, values, className }: { label: string; values: string[]; className: string }) {
  if (values.length === 0) return null;
  return (
    <div className="mb-1.5">
      <span className="font-mono text-[10px] uppercase tracking-wide text-chrome-400">{label}</span>
      <div className="mt-0.5 flex flex-wrap gap-1">
        {values.map((val) => (
          <span key={val} className={`max-w-full truncate rounded-full px-2 py-0.5 font-mono text-[11px] ${className}`}>
            {val}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * One element type in a column: a single collapsed line that expands in place
 * to reveal its ports and actions.
 */
export default function TemplateRow({
  template,
  expanded,
  onToggle,
  rowId,
  instanceCount,
  badge,
  inDiagram,
  actions,
  isNew,
}: TemplateRowProps) {
  const id = rowId ?? template.id;
  const panelId = `template-panel-${id}`;

  return (
    <div
      data-testid="template-row"
      data-template-id={template.id}
      data-new={isNew ? "true" : undefined}
      className={`mb-2 rounded-lg border bg-chrome-900 transition-colors ${
        isNew ? "border-accent-500 ring-1 ring-accent-500/40" : "border-chrome-700"
      }`}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={expanded}
        aria-controls={panelId}
        data-testid="template-row-toggle"
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-chrome-800/60"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`h-3 w-3 shrink-0 text-chrome-400 transition-transform ${expanded ? "rotate-90" : ""}`}
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
        <span className="min-w-0 flex-1 truncate text-sm text-chrome-100" data-testid="template-row-name">
          {template.name}
        </span>
        {instanceCount !== undefined && instanceCount > 0 && (
          <span
            data-testid="template-row-instances"
            title={`Used by ${instanceCount} ${instanceCount === 1 ? "element" : "elements"}`}
            className="shrink-0 rounded bg-accent-500/15 px-1.5 py-0.5 font-mono text-[10px] text-accent-300"
          >
            ×{instanceCount}
          </span>
        )}
        {inDiagram && (
          <span
            data-testid="template-row-in-diagram"
            title="This diagram already has a copy of this type"
            className="shrink-0 rounded-full bg-accent-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-accent-300"
          >
            In diagram
          </span>
        )}
        {badge && (
          <span
            data-testid="template-row-badge"
            className="shrink-0 rounded-full border border-chrome-700 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-chrome-400"
          >
            {badge}
          </span>
        )}
        <span
          className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300"
          data-testid="template-row-type"
        >
          {elementTypeLabel(template.type)}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-chrome-400" data-testid="template-row-ports">
          {template.inputs.length} in · {template.outputs.length} out
        </span>
      </button>

      {expanded && (
        <div id={panelId} data-testid="template-row-panel" className="border-t border-chrome-700 px-3 py-2">
          <PortChips label="In" values={template.inputs} className="bg-sky-500/15 text-sky-300" />
          <PortChips label="Out" values={template.outputs} className="bg-accent-500/15 text-accent-300" />
          {template.inputs.length === 0 && template.outputs.length === 0 && (
            <p className="mb-1.5 text-xs text-chrome-400">No inputs or outputs</p>
          )}
          <div className="flex flex-wrap gap-1">{actions}</div>
        </div>
      )}
    </div>
  );
}
