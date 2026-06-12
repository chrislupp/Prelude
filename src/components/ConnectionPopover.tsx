import { useState, useEffect, useRef, useLayoutEffect } from "react";
import type { N2Element } from "mdo-n2";

export interface PairConnection {
  outputName: string;
  inputName: string;
}

interface VarComboProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder: string;
  autoFocus?: boolean;
  onCommit: () => void;
  testId: string;
}

/**
 * Text field with a suggestion dropdown. The typed text IS the variable name —
 * picking a suggestion just fills it in, and unknown names get created on add.
 */
function VarCombo({ value, onChange, options, placeholder, autoFocus, onCommit, testId }: VarComboProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const query = value.trim().toLowerCase();
  const filtered = options.filter((o) => o.toLowerCase().includes(query));
  const isNew = value.trim() !== "" && !options.includes(value.trim());

  useEffect(() => {
    if (autoFocus) requestAnimationFrame(() => inputRef.current?.focus());
  }, [autoFocus]);

  useEffect(() => {
    setActiveIndex(0);
  }, [value]);

  const pick = (name: string) => {
    onChange(name);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (open && filtered.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        // If the text already exactly matches, Enter commits the add instead
        if (filtered[activeIndex] && filtered[activeIndex] !== value.trim()) {
          pick(filtered[activeIndex]);
        } else {
          setOpen(false);
          onCommit();
        }
        return;
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      onCommit();
      return;
    }
    if (e.key === "Tab" || e.key === "Escape") setOpen(false);
  };

  return (
    <div className="relative min-w-0 flex-1">
      <input
        ref={inputRef}
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 100)}
        onKeyDown={handleKeyDown}
        className="w-full rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1.5 font-mono text-sm text-chrome-100 placeholder:font-sans placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
        data-testid={testId}
      />
      {isNew && (
        <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 rounded bg-accent-500/15 px-1 text-[10px] font-medium uppercase tracking-wide text-accent-400">
          new
        </span>
      )}
      {open && filtered.length > 0 && (
        <div
          className="absolute left-0 top-full z-10 mt-1 max-h-36 w-full overflow-y-auto rounded-md border border-chrome-700 bg-chrome-900 py-1 shadow-lg shadow-black/40"
          data-testid={`${testId}-options`}
        >
          {filtered.map((o, i) => (
            <button
              key={o}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActiveIndex(i)}
              className={`block w-full truncate px-2 py-1 text-left font-mono text-sm text-chrome-200 ${i === activeIndex ? "bg-accent-500/15 text-accent-300" : ""}`}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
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
  /** All variable names known anywhere in the diagram, suggested after the element's own */
  allVariables?: string[];
}

export default function ConnectionPopover({ open, onClose, source, target, connections, onAdd, onRemove, anchorX, anchorY, allVariables = [] }: ConnectionPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [outputName, setOutputName] = useState("");
  const [inputName, setInputName] = useState("");
  const [pos, setPos] = useState({ x: anchorX, y: anchorY });

  // Prefill when there's only one sensible choice
  useEffect(() => {
    if (!open) return;
    setOutputName(source?.outputs.length === 1 ? source.outputs[0] : "");
    setInputName(target?.inputs.length === 1 ? target.inputs[0] : "");
  }, [open, source, target]);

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

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Node;
      // Ignore clicks on nodes React already unmounted (e.g. a picked
      // suggestion) — they'd misreport as "outside" the popover
      if (!target.isConnected) return;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open, onClose]);

  if (!open || !source || !target) return null;

  const out = outputName.trim();
  const inp = inputName.trim();
  // Own variables first, then everything else known in the diagram; the
  // input side also suggests the chosen output name since coupling
  // variables usually keep their name across a connection.
  const outputOptions = [...new Set([...source.outputs, ...allVariables])];
  const inputOptions = [...new Set([...(out ? [out] : []), ...target.inputs, ...allVariables])];
  const isDuplicate = connections.some((c) => c.outputName === out && c.inputName === inp);
  const canAdd = out !== "" && inp !== "" && !isDuplicate;

  const handleAdd = () => {
    if (!canAdd) return;
    onAdd(out, inp);
    setOutputName("");
    setInputName("");
  };

  return (
    <div
      ref={popoverRef}
      className="fixed z-50 w-80 rounded-xl border border-chrome-700 bg-chrome-900/95 p-3 shadow-2xl shadow-black/50 backdrop-blur"
      style={{ left: pos.x, top: pos.y }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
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

      {connections.length > 0 && (
        <ul className="mb-2 flex flex-col gap-1" data-testid="connection-list">
          {connections.map((c) => (
            <li
              key={`${c.outputName}→${c.inputName}`}
              className="group flex items-center justify-between rounded-md bg-chrome-800/70 px-2 py-1 font-mono text-sm text-chrome-200"
            >
              <span className="truncate">
                {c.outputName}
                <span className="mx-1 text-accent-400">→</span>
                {c.inputName}
              </span>
              <button
                onClick={() => onRemove(c.outputName, c.inputName)}
                aria-label={`Remove connection ${c.outputName} to ${c.inputName}`}
                className="ml-2 shrink-0 rounded p-0.5 text-chrome-600 hover:bg-red-500/15 hover:text-red-400 group-hover:text-chrome-400"
                data-testid="remove-connection-btn"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-3.5 w-3.5">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-1.5">
        <VarCombo
          value={outputName}
          onChange={setOutputName}
          options={outputOptions}
          placeholder="output"
          autoFocus
          onCommit={handleAdd}
          testId="output-combo"
        />
        <span className="shrink-0 text-accent-400">→</span>
        <VarCombo
          value={inputName}
          onChange={setInputName}
          options={inputOptions}
          placeholder="input"
          onCommit={handleAdd}
          testId="input-combo"
        />
        <button
          onClick={handleAdd}
          disabled={!canAdd}
          aria-label="Add connection"
          className="shrink-0 rounded-md bg-accent-500 p-1.5 text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-40"
          data-testid="add-connection-btn"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </div>
      {isDuplicate && (
        <p className="mt-1.5 text-xs text-amber-400" data-testid="duplicate-msg">
          This connection already exists.
        </p>
      )}
      <p className="mt-2 text-[11px] text-chrome-400">
        Type a new name to create a variable · Enter to add · Esc to close
      </p>
    </div>
  );
}
