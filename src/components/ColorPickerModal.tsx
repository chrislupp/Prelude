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

import ModalSurface from "./ModalSurface";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cmykToHex,
  hexToCmyk,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  isLightColor,
  parseColorInput,
  rgbToHex,
  toHexColor,
} from "../utils/color";
import type { Cmyk, Rgb } from "../utils/color";
import { formatKey } from "../utils/shortcuts";

interface ColorPickerModalProps {
  /** Settings owns transaction baseline, channels and cancellation when supplied. */
  session?: { original: string; hsv: { h: number; s: number; v: number } };
  onCancel?: () => void;
  onColorChange?: (color: import("../application/settings").SettingsColorValue) => void;
  /** What is being colored — "Driver", "Connection line". Names the dialog. */
  label: string;
  /** The color in force when the picker opened; what Cancel goes back to. */
  value: string;
  /** Called as the color changes, so the diagram and preview keep up. */
  onChange: (hex: string) => void;
  /** Keep and dismiss. Controlled Settings cancellation uses onCancel. */
  onClose: () => void;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** The six hue stops, so the slider track reads as a full spectrum. */
const HUE_TRACK =
  "linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)";

const channels = { R: "Red", G: "Green", B: "Blue", C: "Cyan", M: "Magenta", Y: "Yellow", K: "Black" };

const fieldClasses =
  "w-full rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1.5 text-center font-mono text-xs text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500";

/**
 * One numeric channel. Holds what was typed and commits as soon as it reads as
 * a number, snapping to the canonical value only on blur or when the color
 * changes from elsewhere — so a field cannot rewrite itself mid-keystroke.
 *
 * That matters more here than anywhere else in the app: whole-percent inks
 * cannot address every color, so recomputing CMYK from the committed hex on
 * every keystroke would leave a neighbouring channel twitching by one as you
 * type into this one.
 */
function ChannelField({
  label,
  value,
  max,
  onCommit,
  testId,
}: {
  label: keyof typeof channels;
  value: number;
  max: number;
  onCommit: (n: number) => void;
  testId: string;
}) {
  const canonical = String(value);
  const [draft, setDraft] = useState(canonical);
  const [adjustment, setAdjustment] = useState("");
  const invalid = !draft.trim() || !Number.isFinite(Number(draft)) || Number(draft) < 0 || Number(draft) > max;
  const hint = invalid ? `Use a number from 0 to ${max}.` : adjustment;
  useEffect(() => {
    setDraft((d) => (Number(d) === value ? d : canonical));
  }, [value, canonical]);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={testId} className="text-center label-section text-chrome-400">
        {label}
      </label>
      <input
        type="text"
        id={testId}
        aria-label={`${label} – ${channels[label]}${max === 100 ? " percent" : ""}`}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          setAdjustment(n < 0 || n > max ? `Use 0–${max}. Value limited.` : "");
          if (e.target.value.trim() !== "" && Number.isFinite(n)) {
            onCommit(Math.min(max, Math.max(0, Math.round(n))));
          }
        }}
        aria-describedby={hint ? testId + "-hint" : undefined}
        onBlur={() => {
          if (!draft.trim() || !Number.isFinite(Number(draft))) setAdjustment(`Use 0–${max}. Restored ${canonical}.`);
          setDraft(canonical);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
        }}
        spellCheck={false}
        data-testid={testId}
        className={fieldClasses}
      />
      <span id={testId + "-hint"} role="status" className={hint ? "text-xs text-error-400" : "sr-only"}>{hint}</span>
    </div>
  );
}

/**
 * The app's color picker: a saturation/value square under a hue slider, with
 * the same color stated three ways beside it.
 *
 * The hex is the color of record and the numbers are derived from it. Typing
 * into a channel converts that reading back to a hex, which is what the rest of
 * the app stores — so no rounding is ever accumulated across edits, only
 * applied once at the point someone states a color in inks or channels.
 *
 * The dialog previews live: the diagram behind it, and the style preview above
 * it, follow every drag. Cancel is what makes that safe, so every way out that
 * is not Done — the button, Escape, the backdrop — puts the original back.
 */
export default function ColorPickerModal({ label, value, onChange, onClose, onCancel, session, onColorChange }: ColorPickerModalProps) {
  const hex = toHexColor(value);
  // Captured once: `value` follows the live preview, so only a snapshot taken on
  // open can say what Cancel goes back to.
  const [localOriginal] = useState(() => toHexColor(value));
  const original = session?.original ?? localOriginal;
  const rgb = hexToRgb(hex);
  const cmyk = hexToCmyk(hex);

  // Hue and saturation survive a trip through grey or black, which have neither.
  // Reading them back off the hex each render would swing the square's marker
  // to red the moment the value reached zero.
  const [localHsv, setHsv] = useState(() => hexToHsv(hex));
  useEffect(() => {
    const next = hexToHsv(hex);
    setHsv((prev) =>
      hsvToHex(prev) === hex ? prev : { h: next.s === 0 ? prev.h : next.h, s: next.s, v: next.v },
    );
  }, [hex]);

  const hsv = session?.hsv ?? localHsv;

  const squareRef = useRef<HTMLDivElement>(null);

  const cancel = () => {
    if (onCancel) { onCancel(); return; }
    if (hex !== original) onChange(original);
    onClose();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;

  useEffect(() => {
    // Capture, and swallowed: the settings page listens for Escape to leave the
    // screen and for the settings chord to toggle it. Neither should fire
    // through an open dialog.
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        cancelRef.current();
      } else if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.stopPropagation();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  const setHsvAndEmit = useCallback(
    (next: { h: number; s: number; v: number }) => {
      setHsv(next);
      if (onColorChange) onColorChange({ space: "hsv", value: next });
      else onChange(hsvToHex(next));
    },
    [onChange, onColorChange],
  );

  const pickFromSquare = useCallback(
    (clientX: number, clientY: number) => {
      const box = squareRef.current?.getBoundingClientRect();
      if (!box || box.width === 0 || box.height === 0) return;
      setHsvAndEmit({
        h: hsv.h,
        s: clamp01((clientX - box.left) / box.width),
        v: 1 - clamp01((clientY - box.top) / box.height),
      });
    },
    [hsv.h, setHsvAndEmit],
  );

  const commitRgb = (patch: Partial<Rgb>) => onColorChange ? onColorChange({ space: "rgb", value: { ...rgb, ...patch } }) : onChange(rgbToHex({ ...rgb, ...patch }));
  const commitCmyk = (patch: Partial<Cmyk>) => onColorChange ? onColorChange({ space: "cmyk", value: { ...cmyk, ...patch } }) : onChange(cmykToHex({ ...cmyk, ...patch }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onPointerDown={cancel}
      data-testid="color-picker-backdrop"
    >
      <ModalSurface
        onDismiss={cancel}
        aria-label={`${label} color`}
        onPointerDown={(e) => e.stopPropagation()}
        data-testid="color-picker"
        className="modal-fit flex w-[38rem] flex-col rounded-xl bg-chrome-900 shadow-float"
      >
        <div className="border-b border-chrome-800 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-chrome-100">{label}</h2>
        </div>

        <div className="flex flex-col gap-5 p-5 sm:flex-row">
          <div className="flex w-56 shrink-0 flex-col gap-3">
            {/* Saturation across, value down — the plane a hue is picked on.
                Two gradients stacked: white to the hue, then transparent to
                black over it. */}
            <div
              ref={squareRef}
              role="application"
              aria-label="Saturation and brightness"
              aria-describedby="color-square-help color-square-value"
              tabIndex={0}
              data-testid="color-picker-square"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                pickFromSquare(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) pickFromSquare(e.clientX, e.clientY);
              }}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 0.1 : 0.01;
                const move: Record<string, [number, number]> = {
                  ArrowLeft: [-step, 0],
                  ArrowRight: [step, 0],
                  ArrowUp: [0, step],
                  ArrowDown: [0, -step],
                };
                const d = move[e.key];
                if (!d) return;
                e.preventDefault();
                setHsvAndEmit({ h: hsv.h, s: clamp01(hsv.s + d[0]), v: clamp01(hsv.v + d[1]) });
              }}
              className="relative aspect-square w-full cursor-crosshair touch-none rounded-lg border border-chrome-700 focus:outline-none focus:ring-2 focus:ring-accent-500"
              style={{
                background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hsvToHex(
                  { h: hsv.h, s: 1, v: 1 },
                )})`,
              }}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }}
              />
            </div>

            <span id="color-square-help" className="sr-only">
              Left and right adjust saturation. Up and down adjust brightness.
            </span>
            <span id="color-square-value" className="sr-only" role="status">
              Saturation {Math.round(hsv.s * 100)}%, brightness {Math.round(hsv.v * 100)}%.
            </span>
            <input
              type="range"
              min={0}
              max={359}
              value={Math.round(hsv.h)}
              onChange={(e) => setHsvAndEmit({ ...hsv, h: Number(e.target.value) })}
              aria-label="Hue"
              data-testid="color-picker-hue"
              className="hue-slider h-3.5 w-full cursor-pointer appearance-none rounded-full border border-chrome-500 focus:outline-none focus:ring-2 focus:ring-accent-500"
              style={{ background: HUE_TRACK }}
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {/* The color whole, twice: as itself and as its code. They belong on
                one line because they say the same thing — the channel groups
                below are the color taken apart, which is a different question.
                A `#` gutter labels the field, so it needs no heading of its own
                and none of the width one would have given it. */}
            <div className="flex items-stretch gap-3">
              <div className="flex h-11 flex-1 overflow-hidden rounded-md border border-chrome-700">
                <span
                  className="flex flex-1 items-end justify-center pb-1"
                  style={{ background: original }}
                  data-testid="color-picker-original"
                >
                  <span
                    className={`label-badge ${
                      isLightColor(original) ? "text-black/55" : "text-white/60"
                    }`}
                  >
                    Was
                  </span>
                </span>
                <span
                  className="flex flex-1 items-end justify-center pb-1"
                  style={{ background: hex }}
                  data-testid="color-picker-new"
                >
                  <span
                    className={`label-badge ${
                      isLightColor(hex) ? "text-black/55" : "text-white/60"
                    }`}
                  >
                    Now
                  </span>
                </span>
              </div>
              <HexField hex={hex} onCommit={onChange} />
            </div>

            <div>
              <p className="mb-1.5 label-section text-chrome-400">RGB</p>
              <div className="grid grid-cols-3 gap-2">
                <ChannelField label="R" value={rgb.r} max={255} onCommit={(r) => commitRgb({ r })} testId="color-picker-r" />
                <ChannelField label="G" value={rgb.g} max={255} onCommit={(g) => commitRgb({ g })} testId="color-picker-g" />
                <ChannelField label="B" value={rgb.b} max={255} onCommit={(b) => commitRgb({ b })} testId="color-picker-b" />
              </div>
            </div>

            <div>
              <p className="mb-1.5 label-section text-chrome-400">CMYK %</p>
              <div className="grid grid-cols-4 gap-2">
                <ChannelField label="C" value={cmyk.c} max={100} onCommit={(c) => commitCmyk({ c })} testId="color-picker-c" />
                <ChannelField label="M" value={cmyk.m} max={100} onCommit={(m) => commitCmyk({ m })} testId="color-picker-m" />
                <ChannelField label="Y" value={cmyk.y} max={100} onCommit={(y) => commitCmyk({ y })} testId="color-picker-y" />
                <ChannelField label="K" value={cmyk.k} max={100} onCommit={(k) => commitCmyk({ k })} testId="color-picker-k" />
              </div>
            </div>
          </div>
        </div>

        <div className="touch-roomy flex justify-end gap-2 border-t border-chrome-800 px-5 py-3.5">
          <button
            onClick={cancel}
            title={`Close and restore the original color (${formatKey("escape")})`}
            data-testid="color-picker-cancel"
            className="rounded-md px-3 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Cancel
          </button>
          <button
            onClick={onClose}
            title="Keep this color and close"
            data-testid="color-picker-done"
            className="rounded-md bg-accent-solid px-4 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
          >
            Done
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}

/**
 * The hex, with its `#` held outside the text so the field holds only the six
 * digits — the part anyone actually types or pastes. It still takes everything
 * `parseColorInput` takes, so "0af", "tomato", and "rgb(…)" all land, and the
 * field snaps back to the digits on blur.
 */
function HexField({ hex, onCommit }: { hex: string; onCommit: (hex: string) => void }) {
  const digits = hex.slice(1);
  const [draft, setDraft] = useState(digits);
  const [restored, setRestored] = useState(false);
  const invalid = !parseColorInput(draft);
  useEffect(() => {
    setDraft((d) => (parseColorInput(d) === hex ? d : digits));
  }, [hex, digits]);

  return (
    <div>
      <div className="flex h-11 w-[6.75rem] shrink-0 items-center overflow-hidden rounded-md border border-chrome-700 bg-chrome-950 focus-within:border-accent-500 focus-within:ring-1 focus-within:ring-accent-500">
        <span aria-hidden className="pl-2 font-mono text-xs text-chrome-400">
          #
        </span>
        <input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setRestored(false);
            const parsed = parseColorInput(e.target.value);
            if (parsed && parsed !== hex) onCommit(parsed);
          }}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid || restored ? "picker-hex-hint" : undefined}
          onBlur={() => { setRestored(!parseColorInput(draft)); setDraft(digits); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
          }}
          spellCheck={false}
          aria-label="Hex"
          data-testid="color-picker-hex"
          className="w-full min-w-0 bg-transparent px-1.5 font-mono text-xs text-chrome-100 focus:outline-none"
        />
      </div>
      <p id="picker-hex-hint" role="status" className={invalid || restored ? "w-[6.75rem] text-xs text-error-400" : "sr-only"}>
        {invalid ? "Enter a color such as 2672af." : restored ? "Color restored. Try 2672af." : ""}
      </p>
    </div>
  );
}
