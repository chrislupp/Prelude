// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useState } from "react";
import { color as parseCssColor, hsl as d3Hsl } from "d3";
import { useDiagramStyle } from "../context/DiagramStyleContext";

const ELEMENT_TYPES = [
  { key: "explicit", label: "Explicit discipline" },
  { key: "implicit", label: "Implicit discipline" },
  { key: "group", label: "Group" },
  { key: "partition", label: "Partition" },
  { key: "driver", label: "Driver" },
  { key: "solver", label: "Solver" },
  { key: "datablock", label: "Datablock" },
] as const;

/** <input type="color"> needs #rrggbb; expand shorthand and drop anything else. */
function toHexColor(value: string): string {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "#000000";
}

/**
 * Parses anything a user might paste as a color — "#1a2b3c", "#f00", bare hex
 * like "1a2b3c", named colors like "tomato", or "rgb(…)" — to #rrggbb.
 */
function parseColorInput(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const parsed = parseCssColor(v) ?? (/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(v) ? parseCssColor(`#${v}`) : null);
  return parsed ? parsed.formatHex() : null;
}

/** Accepts "29, 78, 216" triplets as well as anything parseColorInput takes. */
function parseRgbInput(value: string): string | null {
  const m = value.trim().match(/^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/);
  return parseColorInput(m ? `rgb(${m[1]}, ${m[2]}, ${m[3]})` : value);
}

/** Accepts "224, 76%, 48%" (with or without %) as well as full CSS colors. */
function parseHslInput(value: string): string | null {
  const m = value.trim().match(/^(\d{1,3}(?:\.\d+)?)\s*,\s*(\d{1,3}(?:\.\d+)?)%?\s*,\s*(\d{1,3}(?:\.\d+)?)%?$/);
  return parseColorInput(m ? `hsl(${m[1]}, ${m[2]}%, ${m[3]}%)` : value);
}

function formatRgb(hex: string): string {
  const c = parseCssColor(hex)?.rgb();
  return c ? `${c.r}, ${c.g}, ${c.b}` : hex;
}

function formatHsl(hex: string): string {
  const c = d3Hsl(hex);
  const h = Number.isNaN(c.h) ? 0 : Math.round(c.h);
  const s = Number.isNaN(c.s) ? 0 : Math.round(c.s * 100);
  return `${h}, ${s}%, ${Math.round(c.l * 100)}%`;
}

function SectionLabel({ children }: { children: string }) {
  return <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">{children}</p>;
}

/**
 * One representation of a color. Holds what the user typed and commits as soon
 * as the text parses; it only snaps to the canonical form on blur or when the
 * color changes from elsewhere (sibling field, swatch, template applied), so
 * typing/pasting is never clobbered mid-edit.
 */
function ColorTextField({
  hex,
  display,
  parse,
  onChange,
  widthClass,
  testId,
}: {
  hex: string;
  display: (hex: string) => string;
  parse: (text: string) => string | null;
  onChange: (hex: string) => void;
  widthClass: string;
  testId: string;
}) {
  const canonical = display(hex);
  const [draft, setDraft] = useState(canonical);
  useEffect(() => {
    setDraft((d) => (parse(d) === hex ? d : canonical));
  }, [hex, canonical, parse]);

  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parse(e.target.value);
        if (parsed && parsed !== hex) onChange(parsed);
      }}
      onBlur={() => setDraft(canonical)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      spellCheck={false}
      data-testid={testId}
      className={`${widthClass} rounded-md border border-chrome-700 bg-chrome-950 px-1.5 py-0.5 font-mono text-[10px] text-chrome-200 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500`}
    />
  );
}

const COLOR_COLS = { label: "w-[7.5rem] shrink-0", hex: "w-[4.2rem]", rgb: "w-[5.4rem]", hsl: "w-[6rem]" };

function ColorRow({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  testId: string;
}) {
  const hex = toHexColor(value);
  return (
    <div className="flex items-center gap-1.5">
      <span className={`${COLOR_COLS.label} text-xs text-chrome-300`}>{label}</span>
      <ColorTextField hex={hex} display={(h) => h} parse={parseColorInput} onChange={onChange} widthClass={COLOR_COLS.hex} testId={`${testId}-hex`} />
      <ColorTextField hex={hex} display={formatRgb} parse={parseRgbInput} onChange={onChange} widthClass={COLOR_COLS.rgb} testId={`${testId}-rgb`} />
      <ColorTextField hex={hex} display={formatHsl} parse={parseHslInput} onChange={onChange} widthClass={COLOR_COLS.hsl} testId={`${testId}-hsl`} />
      <input
        type="color"
        value={hex}
        onChange={(e) => onChange(e.target.value)}
        data-testid={testId}
        className="h-6 w-8 shrink-0 cursor-pointer rounded border border-chrome-700 bg-transparent p-0"
      />
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  testId,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  testId: string;
}) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="text-xs text-chrome-300">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, n)));
        }}
        data-testid={testId}
        className="w-16 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-right text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
      />
    </label>
  );
}

export default function DiagramStylePanel() {
  const {
    resolved,
    boundary,
    templates,
    baseTemplateId,
    isCustom,
    applyTemplate,
    updateStyle,
    updateBoundary,
    saveAsTemplate,
    deleteTemplate,
    resetToBase,
  } = useDiagramStyle();

  const [saving, setSaving] = useState(false);
  const [saveName, setSaveName] = useState("");

  const activeTemplate = templates.find((t) => t.id === baseTemplateId);
  const canDelete = !isCustom && activeTemplate !== undefined && !activeTemplate.builtin;
  const trimmedName = saveName.trim();
  const isDuplicateName = templates.some((t) => t.name.toLowerCase() === trimmedName.toLowerCase());
  const builtins = templates.filter((t) => t.builtin);
  const userTemplates = templates.filter((t) => !t.builtin);

  const handleSave = async () => {
    if (!trimmedName || isDuplicateName) return;
    await saveAsTemplate(trimmedName);
    setSaving(false);
    setSaveName("");
  };

  return (
    <div>
      <SectionLabel>Template</SectionLabel>
      <div className="mb-2 flex items-center gap-2">
        <select
          value={isCustom ? "__custom" : baseTemplateId}
          onChange={(e) => applyTemplate(e.target.value)}
          data-testid="style-template-select"
          className="flex-1 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1.5 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
        >
          {isCustom && (
            <option value="__custom" disabled>
              Custom{activeTemplate ? ` (based on ${activeTemplate.name})` : ""}
            </option>
          )}
          <optgroup label="Built-in">
            {builtins.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
          {userTemplates.length > 0 && (
            <optgroup label="My templates">
              {userTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {canDelete && (
          <button
            onClick={() => deleteTemplate(baseTemplateId)}
            data-testid="style-template-delete-btn"
            className="rounded-md px-2 py-1.5 text-xs text-chrome-400 hover:bg-chrome-800 hover:text-red-400"
            title="Delete this template"
          >
            Delete
          </button>
        )}
      </div>

      <div className="mb-4 flex items-center gap-2">
        {saving ? (
          <>
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setSaving(false);
                }
              }}
              placeholder="Template name…"
              autoFocus
              data-testid="style-template-name-input"
              className={`flex-1 rounded-md border bg-chrome-950 px-2 py-1 text-xs text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${
                isDuplicateName
                  ? "border-red-500/70 focus:border-red-500 focus:ring-red-500"
                  : "border-chrome-700 focus:border-accent-500 focus:ring-accent-500"
              }`}
            />
            <button
              onClick={handleSave}
              disabled={!trimmedName || isDuplicateName}
              data-testid="style-template-save-confirm-btn"
              className="rounded-md bg-accent-500 px-3 py-1 text-xs font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save
            </button>
            <button
              onClick={() => setSaving(false)}
              className="rounded-md px-2 py-1 text-xs text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => setSaving(true)}
              data-testid="style-template-save-btn"
              className="rounded-md bg-chrome-800 px-3 py-1 text-xs text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100"
            >
              Save as template…
            </button>
            {isCustom && (
              <button
                onClick={resetToBase}
                data-testid="style-reset-btn"
                className="rounded-md px-2 py-1 text-xs text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
              >
                Revert edits
              </button>
            )}
          </>
        )}
      </div>

      <SectionLabel>Colors</SectionLabel>
      <div className="mb-1 flex items-center gap-1.5" aria-hidden>
        <span className={COLOR_COLS.label} />
        <span className={`${COLOR_COLS.hex} font-mono text-[9px] uppercase tracking-wider text-chrome-400`}>Hex</span>
        <span className={`${COLOR_COLS.rgb} font-mono text-[9px] uppercase tracking-wider text-chrome-400`}>RGB</span>
        <span className={`${COLOR_COLS.hsl} font-mono text-[9px] uppercase tracking-wider text-chrome-400`}>HSL</span>
      </div>
      <div className="mb-4 flex flex-col gap-1.5">
        {ELEMENT_TYPES.map(({ key, label }) => (
          <ColorRow
            key={key}
            label={label}
            value={resolved.elements[key].strokeColor}
            onChange={(c) => updateStyle({ elements: { [key]: { strokeColor: c } } })}
            testId={`style-color-${key}`}
          />
        ))}
        <ColorRow
          label="Container boundary"
          value={boundary.groupStroke}
          onChange={(c) => updateBoundary({ groupStroke: c })}
          testId="style-color-boundary"
        />
        <ColorRow
          label="Connection line"
          value={resolved.connection.lineColor}
          onChange={(c) => updateStyle({ connection: { lineColor: c } })}
          testId="style-color-connection"
        />
        <ColorRow
          label="Coupling point"
          value={resolved.couplingPoint.stroke}
          onChange={(c) => updateStyle({ couplingPoint: { stroke: c } })}
          testId="style-color-coupling"
        />
        <ColorRow
          label="Process line"
          value={resolved.process.lineColor}
          onChange={(c) => updateStyle({ process: { lineColor: c } })}
          testId="style-color-process"
        />
      </div>

      <SectionLabel>Lines &amp; points</SectionLabel>
      <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5">
        <NumberField
          label="Connection width"
          value={resolved.connection.lineWidth}
          onChange={(n) => updateStyle({ connection: { lineWidth: n } })}
          min={1}
          max={30}
          testId="style-connection-width"
        />
        <NumberField
          label="Point radius"
          value={resolved.couplingPoint.radius}
          onChange={(n) => updateStyle({ couplingPoint: { radius: n } })}
          min={2}
          max={20}
          step={0.5}
          testId="style-coupling-radius"
        />
        <NumberField
          label="Process width"
          value={resolved.process.lineWidth}
          onChange={(n) => updateStyle({ process: { lineWidth: n } })}
          min={0.5}
          max={10}
          step={0.5}
          testId="style-process-width"
        />
        <NumberField
          label="Arrowhead size"
          value={resolved.process.arrowScale}
          onChange={(n) => updateStyle({ process: { arrowScale: n } })}
          min={0}
          max={1}
          step={0.1}
          testId="style-process-arrow"
        />
      </div>

      <SectionLabel>Text &amp; shape</SectionLabel>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
        <label className="flex items-center justify-between gap-2">
          <span className="text-xs text-chrome-300">Font family</span>
          <input
            type="text"
            value={resolved.text.fontFamily}
            onChange={(e) => updateStyle({ text: { fontFamily: e.target.value } })}
            data-testid="style-font-family"
            className="w-28 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          />
        </label>
        <NumberField
          label="Font size"
          value={resolved.text.fontSize}
          onChange={(n) => updateStyle({ text: { fontSize: n } })}
          min={6}
          max={36}
          testId="style-font-size"
        />
        <NumberField
          label="Corner radius"
          value={resolved.dimensions.cornerRadius}
          onChange={(n) => updateStyle({ dimensions: { cornerRadius: n } })}
          min={0}
          max={40}
          testId="style-corner-radius"
        />
        <NumberField
          label="Stroke width"
          value={resolved.dimensions.strokeWidth}
          onChange={(n) => updateStyle({ dimensions: { strokeWidth: n } })}
          min={0.5}
          max={8}
          step={0.5}
          testId="style-stroke-width"
        />
      </div>

      <p className="mt-4 text-xs text-chrome-400">
        Changes apply to the open diagram immediately and are used for exports and new diagrams.
      </p>
    </div>
  );
}
