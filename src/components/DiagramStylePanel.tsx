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

import { Required, useFormFeedback } from "./FormFeedback";
import { useEffect, useState } from "react";
import { useSettingsController, useSettingsSnapshot } from "../context/SettingsContext";
import type { SettingsColorField } from "../application/settings";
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
  const [restored, setRestored] = useState(false);
  const invalid = !parseColorInput(draft);
  useEffect(() => {
    setDraft((d) => (parseColorInput(d) === hex ? d : hex));
  }, [hex]);

  return (
    <div className={widthClass}>
      <input
        type="text"
        aria-invalid={invalid || undefined}
        aria-describedby={invalid || restored ? testId + "-hint" : undefined}
        value={draft}
        onChange={(e) => {
          setRestored(false);
          setDraft(e.target.value);
          const parsed = parseColorInput(e.target.value);
          if (parsed && parsed !== hex) onChange(parsed);
        }}
        onBlur={() => { setRestored(!parseColorInput(draft)); setDraft(hex); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        spellCheck={false}
        id={testId} data-testid={testId}
        className={`${widthClass} shrink-0 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 font-mono text-[10px] text-chrome-200 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500`}
      />
      <p role="status" id={testId + "-hint"} className={invalid || restored ? "text-xs text-error-400" : "sr-only"}>
        {invalid ? "Enter a color such as #2672af." : restored ? "Color restored. Try #2672af." : ""}
      </p>
    </div>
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
      <label htmlFor={`${testId}-hex`} className="min-w-0 flex-1 truncate text-xs text-chrome-300">{label}</label>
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
  // Keep a partial number editable while the live preview uses the nearest
  // allowed value. Blur reveals the applied value and leaves the reason visible.
  const [adjustment, setAdjustment] = useState<{ text: string | null; applied: number } | null>(null);
  const adjusted = adjustment?.applied === value;
  useEffect(() => {
    if (!adjusted) setAdjustment(null);
  }, [adjusted]);
  return (
    <div>
      <label className="flex items-center justify-between gap-2">
        <span className="text-xs text-chrome-300">{label}</span>
        <input
          type="number"
          value={adjusted ? adjustment.text ?? value : value}
          aria-invalid={adjusted && adjustment.text !== null || undefined}
          aria-describedby={adjusted ? testId + "-hint" : undefined}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            const applied = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value;
            setAdjustment(n === applied ? null : { text: e.target.value, applied });
            if (applied !== value) onChange(applied);
          }}
          onBlur={() => setAdjustment(prev => prev && { ...prev, text: null })}
          onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
          data-testid={testId}
          className="w-16 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-right text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
        />
      </label>
      {adjusted && <p role="status" id={testId + "-hint"} className="text-xs text-error-400">Use a value from {min} to {max}. Applied {value}.</p>}
    </div>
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
  const styleSource = useDiagramStyle(); // D3 render inputs only
  const controller = useSettingsController();
  const snapshot = useSettingsSnapshot();
  const { active: { style: styleInput, boundary }, templates } = styleSource.getCurrent();
  const { basePresetId: baseTemplateId, custom: isCustom, colors, numbers, fontFamily, presets } = snapshot.style;
  const [invalidFont, setInvalidFont] = useState<string | null>(null);
  const fontError = invalidFont !== null ? "Use at most 200 characters and remove control characters from the font family." : undefined;
  const draft = snapshot.presetDraft;
  const picking = snapshot.modal?.kind === "color" ? snapshot.modal : null;
  const saving = draft !== null;
  const saveName = draft?.name ?? "";
  const trimmedName = saveName.trim();
  const isDuplicateName = draft?.validation === "duplicate";
  const feedback = useFormFeedback(draft?.id, {
    "style-template-name": !saving ? undefined : !trimmedName ? "Enter a template name." : isDuplicateName ? "Choose a different template name. This one is in use."
      : draft?.validation === "too-long" ? "Use a template name of at most 120 characters." : undefined,
    "style-font-family": fontError,
  });
  const busy = snapshot.operation !== null;
  const presetCommand = (kind: "save-preset" | "cancel-preset") => {
    const current = controller.getSnapshot().modal;
    if (current?.kind === "preset" && current.id === draft?.id) return controller.dispatch({ kind, draftId: current.id, revision: current.revision });
  };
  const setSaving = (open: boolean) => { if (open) void controller.dispatch({ kind: "begin-preset" }); else void presetCommand("cancel-preset"); };
  const setSaveName = (name: string) => {
    const current = controller.getSnapshot().modal;
    if (current?.kind === "preset" && current.id === draft?.id) void controller.dispatch({ kind: "set-preset-name", draftId: current.id, revision: current.revision, name });
  };
  const handleSave = () => { if (!busy && feedback.validate()) void presetCommand("save-preset"); };
  const applyTemplate = (presetId: string) => { setInvalidFont(null); void controller.dispatch({ kind: "apply-preset", presetId }); };
  const deleteTemplate = (presetId: string) => { void controller.dispatch({ kind: "delete-preset", presetId }); };
  const resetToBase = () => { setInvalidFont(null); void controller.dispatch({ kind: "reset-style" }); };
  const setColor = (field: SettingsColorField, value: string) => { void controller.dispatch({ kind: "set-color", field, value }); };
  const colorCommand = (kind: "commit-color" | "cancel-color") => {
    const current = controller.getSnapshot().modal;
    if (current?.kind === "color" && current.id === picking?.id) void controller.dispatch({ kind, draftId: current.id, revision: current.revision });
  };

  // Rebuilt every render off the live style, so a row — and the picker reading
  // through one — always states the color currently in force rather than the one
  // it was opened with.
  const elementRows: ColorRowSpec[] = ELEMENT_TYPES.map(({ key, label }) => ({
    id: key,
    label,
    value: colors[key],
    onChange: (c) => setColor(key, c),
  }));

  const markRows: ColorRowSpec[] = [
    {
      id: "boundary",
      label: "Container boundary",
      value: colors.boundary,
      onChange: (c) => setColor("boundary", c),
    },
    {
      id: "connection",
      label: "Connection line",
      value: colors.connection,
      onChange: (c) => setColor("connection", c),
    },
    {
      id: "coupling",
      label: "Coupling point",
      value: colors.coupling,
      onChange: (c) => setColor("coupling", c),
    },
    {
      id: "process",
      label: "Process line",
      value: colors.process,
      onChange: (c) => setColor("process", c),
    },
  ];

  const renderRows = (rows: ColorRowSpec[]) =>
    rows.map((row) => (
      <ColorRow
        key={row.id}
        label={row.label}
        value={row.value}
        onChange={row.onChange}
        onPick={() => { void controller.dispatch({ kind: "begin-color", field: row.id as SettingsColorField }); }}
        testId={`style-color-${row.id}`}
      />
    ));

  return (
    <div className="flex flex-col gap-12">
      {picking && (
        <ColorPickerModal
          key={picking.id}
          label={picking.label}
          value={picking.current}
          session={picking}
          onColorChange={(color) => {
            const current = controller.getSnapshot().modal;
            if (current?.kind === "color" && current.id === picking?.id) void controller.dispatch({ kind: "preview-color", draftId: current.id, revision: current.revision, color });
          }}
          onChange={(value) => {
            const current = controller.getSnapshot().modal;
            if (current?.kind === "color" && current.id === picking?.id) void controller.dispatch({ kind: "preview-color", draftId: current.id, revision: current.revision, color: { space: "hex", value } });
          }}
          onCancel={() => colorCommand("cancel-color")}
          onClose={() => colorCommand("commit-color")}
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

      {(draft?.error || snapshot.error) && <p role="alert" className={`text-xs text-error-400 ${MEASURE}`}>{(draft?.error ?? snapshot.error)?.message}</p>}
      <section className={MEASURE}>
        <SectionLabel>Style</SectionLabel>
        {snapshot.style.presetsLoading && <p role="status" className="mb-3 text-xs text-chrome-400">Loading saved styles…</p>}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {presets.map((template) => {
            const renderInput = templates.find((t) => t.id === template.id)!;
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
                    style={renderInput.style}
                    boundary={renderInput.boundary}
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
                    disabled={busy || snapshot.style.presetsLoading}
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

        {saving && <label htmlFor="style-template-name" className="mt-4 block text-xs text-chrome-300">Template name<Required /></label>}
        <div className="mt-5 flex items-center gap-2">
          {saving ? (
            <>
              <input
                type="text"
                required {...feedback.field("style-template-name")}
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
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
                  feedback.message("style-template-name")
                    ? "border-error-500/70 focus:border-error-500 focus:ring-error-500"
                    : "border-chrome-500 focus:border-accent-500 focus:ring-accent-500"
                }`}
              />
              <button
                onClick={handleSave}
                disabled={busy}
                title={feedback.message("style-template-name") || `Save the current style as a template (${formatKey("enter")})`}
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
                disabled={busy || snapshot.style.presetsLoading}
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
        {saving && <div role="status">{feedback.error("style-template-name")}</div>}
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
              value={numbers.minWidth}
              onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "minWidth", value }); }}
              min={20}
              max={numbers.maxWidth}
              step={5}
              testId="style-min-width"
            />
            <NumberField
              label="Maximum width"
              value={numbers.maxWidth}
              onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "maxWidth", value }); }}
              min={numbers.minWidth}
              max={600}
              step={5}
              testId="style-max-width"
            />
            <NumberField
              label="Horizontal padding"
              value={numbers.paddingHorizontal}
              onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "paddingHorizontal", value }); }}
              min={0}
              max={60}
              testId="style-padding-horizontal"
            />
            <NumberField
              label="Vertical padding"
              value={numbers.paddingVertical}
              onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "paddingVertical", value }); }}
              min={0}
              max={80}
              testId="style-padding-vertical"
            />
            <NumberField
              label="Corner radius"
              value={numbers.cornerRadius}
              onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "cornerRadius", value }); }}
              min={0}
              max={40}
              testId="style-corner-radius"
            />
            <NumberField
              label="Stroke width"
              value={numbers.strokeWidth}
              onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "strokeWidth", value }); }}
              min={0.5}
              max={8}
              step={0.5}
              testId="style-stroke-width"
            />
          </div>
        </section>

        <div className="flex flex-col gap-10">
          <section>
            <SectionLabel>Lines &amp; points</SectionLabel>
            <div className="flex flex-col gap-3">
              <NumberField
                label="Connection width"
                value={numbers.connectionWidth}
                onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "connectionWidth", value }); }}
                min={1}
                max={30}
                testId="style-connection-width"
              />
              <NumberField
                label="Point radius"
                value={numbers.pointRadius}
                onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "pointRadius", value }); }}
                min={2}
                max={20}
                step={0.5}
                testId="style-coupling-radius"
              />
              <NumberField
                label="Process width"
                value={numbers.processWidth}
                onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "processWidth", value }); }}
                min={0.5}
                max={10}
                step={0.5}
                testId="style-process-width"
              />
              <NumberField
                label="Arrowhead size"
                value={numbers.arrowScale}
                onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "arrowScale", value }); }}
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
                  id="style-font-family"
                  aria-invalid={!!fontError || undefined}
                  aria-describedby={fontError ? "style-font-family-error" : undefined}
                  value={invalidFont ?? fontFamily}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value.length > 200 || /[\u0000-\u001f]/.test(value)) {
                      setInvalidFont(value);
                      return;
                    }
                    setInvalidFont(null);
                    void controller.dispatch({ kind: "set-font-family", value });
                  }}
                  data-testid="style-font-family"
                  className="w-28 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                />
              </label>
              <p id="style-font-family-error" role="status" className={fontError ? "text-xs text-error-400" : "sr-only"}>{fontError}</p>
              <NumberField
                label="Font size"
                value={numbers.fontSize}
                onChange={(value) => { void controller.dispatch({ kind: "set-number", field: "fontSize", value }); }}
                min={6}
                max={36}
                testId="style-font-size"
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
