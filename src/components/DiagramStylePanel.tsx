// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useState } from "react";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { parseColorInput, toHexColor } from "../utils/color";
import { formatKey } from "../utils/shortcuts";
import ColorPickerModal from "./ColorPickerModal";
import StylePreview from "./StylePreview";

const ELEMENT_TYPES = [
  { key: "explicit", label: "Explicit discipline" },
  { key: "implicit", label: "Implicit discipline" },
  { key: "group", label: "Group" },
  { key: "partition", label: "Partition" },
  { key: "driver", label: "Driver" },
  { key: "solver", label: "Solver" },
  { key: "datablock", label: "Datablock" },
] as const;

function SectionLabel({ children }: { children: string }) {
  return <p className="mb-3 label-section text-chrome-400">{children}</p>;
}

/**
 * One representation of a color. Holds what the user typed and commits as soon
 * as the text parses; it only snaps to the canonical form on blur or when the
 * color changes from elsewhere (sibling field, swatch, template applied), so
 * typing/pasting is never clobbered mid-edit.
 */
function ColorTextField({
  hex,
  onChange,
  widthClass,
  testId,
}: {
  hex: string;
  onChange: (hex: string) => void;
  widthClass: string;
  testId: string;
}) {
  const [draft, setDraft] = useState(hex);
  useEffect(() => {
    setDraft((d) => (parseColorInput(d) === hex ? d : hex));
  }, [hex]);

  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parseColorInput(e.target.value);
        if (parsed && parsed !== hex) onChange(parsed);
      }}
      onBlur={() => setDraft(hex)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      spellCheck={false}
      data-testid={testId}
      className={`${widthClass} shrink-0 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 font-mono text-[10px] text-chrome-200 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500`}
    />
  );
}

/**
 * The hex column, cut to "#00b2a9" and pinned: as a flex item it would
 * otherwise be squeezed under its stated width and clip the value silently
 * rather than overflow visibly. The label beside it takes the rest, so a color
 * row justifies exactly like a number row and the two align without either
 * being told a width.
 */
const HEX_COL = "w-[5.5rem] shrink-0";

function ColorRow({
  label,
  value,
  onChange,
  onPick,
  testId,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  onPick: () => void;
  testId: string;
}) {
  const hex = toHexColor(value);
  return (
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1 truncate text-xs text-chrome-300">{label}</span>
      <ColorTextField
        hex={hex}
        onChange={onChange}
        widthClass={HEX_COL}
        testId={`${testId}-hex`}
      />
      {/* The swatch is the way into the picker rather than a preview beside a
          field: a color is chosen by looking at it, and the hex here is for
          reading one off and pasting one in. */}
      <button
        type="button"
        onClick={onPick}
        aria-label={`Choose ${label.toLowerCase()} color`}
        title={`Choose ${label.toLowerCase()} color`}
        data-testid={testId}
        className="h-7 w-10 shrink-0 rounded border border-chrome-700 transition hover:border-chrome-600 focus:outline-none focus:ring-2 focus:ring-accent-500"
        style={{ background: hex }}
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
        className="w-16 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-right text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
      />
    </label>
  );
}

/**
 * The width every run of controls is set to, on the same left edge as every
 * other settings panel.
 *
 * It is two color rows and the gap between them — the widest thing here that
 * cannot be reflowed — so the rows fill their tracks instead of leaving a
 * gutter down one side of each. The preview above stays the full column, which
 * is the one place the extra width buys anything: it is the picture, and the
 * controls are the measure underneath it.
 */
const MEASURE = "w-full";

/** One row of the color table: what it is called, what it is, and how to set it. */
interface ColorRowSpec {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

/** A named run of color rows. */
function ColorGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2.5 text-xs font-medium text-chrome-200">{title}</p>
      <div className="flex flex-col gap-2.5">{children}</div>
    </div>
  );
}

/** The card chrome shared by every style template tile. */
function templateCardClasses(selected: boolean): string {
  return `flex w-full flex-col gap-2.5 rounded-lg border p-2.5 text-left transition ${
    selected
      ? "border-accent-500 bg-accent-500/10"
      : "border-chrome-700 hover:border-chrome-600 hover:bg-chrome-800"
  }`;
}

export default function DiagramStylePanel() {
  const {
    styleInput,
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
  /** Which row's picker is open, by id — never the row's value. */
  const [pickingId, setPickingId] = useState<string | null>(null);

  const trimmedName = saveName.trim();
  const isDuplicateName = templates.some((t) => t.name.toLowerCase() === trimmedName.toLowerCase());

  const handleSave = async () => {
    if (!trimmedName || isDuplicateName) return;
    await saveAsTemplate(trimmedName);
    setSaving(false);
    setSaveName("");
  };

  // Rebuilt every render off the live style, so a row — and the picker reading
  // through one — always states the color currently in force rather than the one
  // it was opened with.
  const elementRows: ColorRowSpec[] = ELEMENT_TYPES.map(({ key, label }) => ({
    id: key,
    label,
    value: resolved.elements[key].strokeColor,
    onChange: (c) => updateStyle({ elements: { [key]: { strokeColor: c } } }),
  }));

  const markRows: ColorRowSpec[] = [
    {
      id: "boundary",
      label: "Container boundary",
      value: boundary.groupStroke,
      onChange: (c) => updateBoundary({ groupStroke: c }),
    },
    {
      id: "connection",
      label: "Connection line",
      value: resolved.connection.lineColor,
      onChange: (c) => updateStyle({ connection: { lineColor: c } }),
    },
    {
      id: "coupling",
      label: "Coupling point",
      value: resolved.couplingPoint.stroke,
      onChange: (c) => updateStyle({ couplingPoint: { stroke: c } }),
    },
    {
      id: "process",
      label: "Process line",
      value: resolved.process.lineColor,
      onChange: (c) => updateStyle({ process: { lineColor: c } }),
    },
  ];

  const picking = [...elementRows, ...markRows].find((r) => r.id === pickingId) ?? null;

  const renderRows = (rows: ColorRowSpec[]) =>
    rows.map((row) => (
      <ColorRow
        key={row.id}
        label={row.label}
        value={row.value}
        onChange={row.onChange}
        onPick={() => setPickingId(row.id)}
        testId={`style-color-${row.id}`}
      />
    ));

  return (
    <div className="flex flex-col gap-12">
      {picking && (
        <ColorPickerModal
          label={picking.label}
          value={picking.value}
          onChange={picking.onChange}
          onClose={() => setPickingId(null)}
        />
      )}
      {/* The preview leads and then stays: every control below it changes what
          it shows, and a picture you have to scroll back up to is no help in
          deciding whether an edit was an improvement. It carries no heading —
          a drawing of the diagram is not something a label has to introduce —
          and it bleeds over the column's top padding so nothing slides out
          from under it. Height, not width, is what sizes the drawing, so it
          takes as much of the window as it can without crowding out the
          controls it belongs to — and grows with the column, so widening one
          does not leave the drawing marooned in more empty sheet. */}
      <div className="sticky top-0 z-10 -mt-10 bg-chrome-950 pb-4 pt-10">
        <StylePreview
          style={styleInput}
          boundary={boundary}
          className={`${MEASURE} h-[min(46vh,30rem)] rounded-xl border border-chrome-700`}
          testId="style-live-preview"
        />
        <div
          className="pointer-events-none absolute inset-x-0 top-full h-6 bg-gradient-to-b from-chrome-950 to-transparent"
          aria-hidden
        />
      </div>

      <section className={MEASURE}>
        <SectionLabel>Style</SectionLabel>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((template) => {
            const selected = template.id === baseTemplateId;
            return (
              <div key={template.id} className="relative">
                <button
                  onClick={() => applyTemplate(template.id)}
                  data-testid={`style-template-${template.id}-btn`}
                  aria-pressed={selected}
                  title={`Use the ${template.name} style`}
                  className={templateCardClasses(selected)}
                >
                  <StylePreview
                    style={template.style}
                    boundary={template.boundary}
                    className="aspect-video w-full rounded-md border border-chrome-800"
                  />
                  <span className="flex min-w-0 items-center gap-2 px-0.5 pb-0.5">
                    <span className="truncate text-sm font-medium text-chrome-100">{template.name}</span>
                    {selected && isCustom && (
                      <span
                        data-testid="style-edited-badge"
                        className="shrink-0 rounded-sm bg-chrome-700 px-1.5 py-px label-badge text-chrome-300"
                      >
                        Edited
                      </span>
                    )}
                  </span>
                </button>
                {!template.builtin && (
                  // Only offered on a template you made: deleting is the one
                  // action here that cannot be undone by clicking another card.
                  <button
                    onClick={() => deleteTemplate(template.id)}
                    data-testid={`style-template-${template.id}-delete-btn`}
                    aria-label={`Delete ${template.name}`}
                    title={`Delete ${template.name}`}
                    className="absolute right-2 top-2 rounded-md bg-chrome-900 px-2 py-1 text-xs leading-none text-chrome-400 transition hover:bg-chrome-800 hover:text-error-400"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center gap-2">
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
                className={`w-64 rounded-md border bg-chrome-950 px-2.5 py-1.5 text-xs text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${
                  isDuplicateName
                    ? "border-error-500/70 focus:border-error-500 focus:ring-error-500"
                    : "border-chrome-500 focus:border-accent-500 focus:ring-accent-500"
                }`}
              />
              <button
                onClick={handleSave}
                disabled={!trimmedName || isDuplicateName}
                title={
                  isDuplicateName
                    ? "A template with this name already exists"
                    : `Save the current style as a template (${formatKey("enter")})`
                }
                data-testid="style-template-save-confirm-btn"
                className="rounded-md bg-accent-solid px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                Save
              </button>
              <button
                onClick={() => setSaving(false)}
                title={`Close without saving a template (${formatKey("escape")})`}
                className="rounded-md px-2.5 py-1.5 text-xs text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setSaving(true)}
                title="Save the current style as a new template"
                data-testid="style-template-save-btn"
                className="rounded-md bg-chrome-800 px-3 py-1.5 text-xs text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100"
              >
                Save as Template…
              </button>
              {isCustom && (
                <button
                  onClick={resetToBase}
                  title={`Discard your edits to ${templates.find((t) => t.id === baseTemplateId)?.name ?? "this style"}`}
                  data-testid="style-reset-btn"
                  className="rounded-md px-2.5 py-1.5 text-xs text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
                >
                  Revert edits
                </button>
              )}
            </>
          )}
        </div>
      </section>

      <section className={MEASURE}>
        <SectionLabel>Colors</SectionLabel>
        {/* Split by what the color belongs to rather than run as one list of
            eleven: the boxes on the diagonal are one decision, the marks
            between them another. Two columns only where the row fits twice. */}
        <div className="grid grid-cols-1 gap-x-12 gap-y-10 xl:grid-cols-2">
          <ColorGroup title="Elements">{renderRows(elementRows)}</ColorGroup>
          <ColorGroup title="Connections &amp; boundaries">{renderRows(markRows)}</ColorGroup>
        </div>
      </section>

      {/* Six against four-plus-two: the two columns come out level, and each
          group still holds only things that belong together. */}
      <div className={`grid grid-cols-1 gap-x-12 gap-y-10 xl:grid-cols-2 ${MEASURE}`}>
        <section>
          <SectionLabel>Element boxes</SectionLabel>
          <div className="flex flex-col gap-3">
            {/* The two widths bound each other rather than being free: a
                maximum under the minimum is not a narrower box, it is a
                contradiction the layout has to resolve on its own. */}
            <NumberField
              label="Minimum width"
              value={resolved.dimensions.minWidth}
              onChange={(n) => updateStyle({ dimensions: { minWidth: n } })}
              min={20}
              max={resolved.dimensions.maxWidth}
              step={5}
              testId="style-min-width"
            />
            <NumberField
              label="Maximum width"
              value={resolved.dimensions.maxWidth}
              onChange={(n) => updateStyle({ dimensions: { maxWidth: n } })}
              min={resolved.dimensions.minWidth}
              max={600}
              step={5}
              testId="style-max-width"
            />
            <NumberField
              label="Horizontal padding"
              value={resolved.dimensions.paddingHorizontal}
              onChange={(n) => updateStyle({ dimensions: { paddingHorizontal: n } })}
              min={0}
              max={60}
              testId="style-padding-horizontal"
            />
            <NumberField
              label="Vertical padding"
              value={resolved.dimensions.paddingVertical}
              onChange={(n) => updateStyle({ dimensions: { paddingVertical: n } })}
              min={0}
              max={80}
              testId="style-padding-vertical"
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
          <p className="mt-3 text-[11px] leading-snug text-chrome-400">
            A box is its label plus this padding, held between the two widths — the padding is the
            total, so half of it lands on each side. Raising any of them spreads the whole diagram,
            since every box sits on the diagonal.
          </p>
        </section>

        <div className="flex flex-col gap-10">
          <section>
            <SectionLabel>Lines &amp; points</SectionLabel>
            <div className="flex flex-col gap-3">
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
          </section>

          <section>
            <SectionLabel>Text</SectionLabel>
            <div className="flex flex-col gap-3">
              <label className="flex items-center justify-between gap-2">
                <span className="text-xs text-chrome-300">Font family</span>
                <input
                  type="text"
                  value={resolved.text.fontFamily}
                  onChange={(e) => updateStyle({ text: { fontFamily: e.target.value } })}
                  data-testid="style-font-family"
                  className="w-28 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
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
            </div>
          </section>
        </div>
      </div>

      <p className={`text-xs text-chrome-400 ${MEASURE}`}>
        Changes apply to the open diagram immediately and are used for exports and new diagrams.
      </p>
    </div>
  );
}
