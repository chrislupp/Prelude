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

import { resolveStyle } from "mdo-n2";
import type { N2StyleInput } from "mdo-n2";
import type { ActiveDiagramStyle, BoundaryStyle, DiagramStyleTemplate } from "../utils/styleTemplates";
import { cmykToHex, hexToCmyk, hexToHsv, hexToRgb, hsvToHex, parseColorInput, rgbToHex } from "../utils/color";
import type { Cmyk, Hsv, Rgb } from "../utils/color";
import type { NavigationResult, NavigationService } from "./navigation";
import { COLOR_FIELDS, COLOR_LABELS, NUMBER_RANGES, colorPatch, colorPath, colorValues, numberPatch, numberValues } from "./settingsFields";
import type { SettingsColorField, SettingsNumberField } from "./settingsFields";
export type { SettingsColorField, SettingsNumberField } from "./settingsFields";

export type SettingsSection = "appearance" | "diagram-style" | "updates";
export type SettingsMode = "system" | "light" | "dark";
export interface SettingsPalette {
  id: string; label: string;
  modes: Record<"light" | "dark", {
    chrome: Record<950 | 900 | 800 | 700 | 600 | 400 | 300 | 200 | 100, string>;
    accent: Record<600 | 500 | 400 | 300, string>; accentForeground: string;
  }>;
}
export interface SettingsUpdateState {
  status: "idle" | "checking" | "available" | "downloading" | "downloaded" | "up-to-date" | "unavailable" | "error" | "unsupported";
  currentVersion: string; availableVersion: string | null; releaseName: string | null; releaseNotes: string | null; releaseDate: string | null;
  percent: number; transferred: number; total: number; bytesPerSecond: number; message: string | null;
  trigger: "auto" | "manual" | null; checkedAt: number | null;
}
export interface SettingsUpdatePreferences { autoCheck: boolean; allowPrerelease: boolean }
export interface SettingsError { code: "invalid" | "failed"; message: string }
export interface SettingsColorDraft {
  kind: "color"; id: string; revision: number; field: SettingsColorField; label: string;
  original: string; current: string; rgb: Rgb; cmyk: Cmyk; hsv: Hsv;
  /** Field ownership token, distinct from the display/draft revision. */
  fieldRevision: string; owned: boolean;
}
export interface SettingsPresetDraft {
  kind: "preset"; id: string; revision: number; name: string; validation: "blank" | "duplicate" | "too-long" | null;
  error: SettingsError | null;
}
export interface SettingsSnapshot {
  schemaVersion: 1; controllerId: string; revision: number; active: boolean; section: SettingsSection;
  navigation: { origin: "/diagram" | null; returnRoute: "/" | "/diagram"; busy: boolean };
  appearance: { mode: SettingsMode; resolved: "light" | "dark"; paletteId: string; palettes: SettingsPalette[];
    icon: { capability: "none" | "running" | "installed"; current: "light" | "dark" | null; busy: boolean; error: SettingsError | null } };
  style: { revision: number; basePresetId: string; custom: boolean; presetsLoading: boolean;
    colors: Record<SettingsColorField, string>; numbers: Record<SettingsNumberField, number>; fontFamily: string;
    boundary: { groupStroke: string; groupDash: string };
    ranges: Record<SettingsNumberField, { min: number; max: number; step: number }>;
    presets: { id: string; name: string; builtin: boolean }[];
    /** Invalidation token only. No native image asset protocol is implemented. */
    preview: { revision: number; state: "renderer-required" } };
  updates: { version: string; supported: boolean; state: SettingsUpdateState; preferences: SettingsUpdatePreferences; busy: boolean; error: SettingsError | null };
  modal: SettingsColorDraft | SettingsPresetDraft | null;
  presetDraft: SettingsPresetDraft | null;
  operation: { id: string; kind: "save-preset" | "delete-preset"; targetId: string } | null;
  error: SettingsError | null;
}
export type SettingsColorValue = { space: "hex"; value: string } | { space: "rgb"; value: Rgb } | { space: "cmyk"; value: Cmyk } | { space: "hsv"; value: Hsv };
type DraftIdentity = { draftId: string; revision: number };
export type SettingsCommand =
  | { kind: "select-section"; section: SettingsSection } | { kind: "back" }
  | { kind: "set-appearance"; mode: SettingsMode } | { kind: "set-palette"; paletteId: string }
  | { kind: "set-icon"; icon: "light" | "dark" } | { kind: "apply-preset"; presetId: string }
  | { kind: "set-number"; field: SettingsNumberField; value: number } | { kind: "set-font-family"; value: string }
  | { kind: "set-color"; field: SettingsColorField; value: string } | { kind: "reset-style" }
  | { kind: "begin-color"; field: SettingsColorField }
  | ({ kind: "preview-color"; color: SettingsColorValue } & DraftIdentity)
  | ({ kind: "commit-color" | "cancel-color" } & DraftIdentity)
  | { kind: "begin-preset" } | ({ kind: "set-preset-name"; name: string } & DraftIdentity)
  | ({ kind: "save-preset" | "cancel-preset" } & DraftIdentity)
  | { kind: "delete-preset"; presetId: string }
  | { kind: "set-update-preference"; preference: keyof SettingsUpdatePreferences; value: boolean }
  | { kind: "check-updates" | "download-update" | "install-update" | "open-releases" };
export interface SettingsOutcome {
  status: "applied" | "invalid" | "blocked" | "unsupported" | "stale" | "failed";
  error: SettingsError | null; navigation: NavigationResult | null;
}
/** Internal ports contain operations; none are ever published in feature DTOs. */
export interface SettingsDependencies {
  theme: { getCurrent(): { appearanceMode: SettingsMode; theme: "light" | "dark"; paletteId: string };
    palettes: SettingsPalette[]; setAppearanceMode(mode: SettingsMode): void; setPaletteId(id: string): void };
  style: { getCurrent(): { active: ActiveDiagramStyle; templates: DiagramStyleTemplate[]; revision: number; templatesReady: boolean };
    fieldRevision(path: string): string; applyTemplate(id: string): void; updateStyle(patch: N2StyleInput): void;
    updateBoundary(patch: Partial<BoundaryStyle>): void; resetToBase(): void;
    saveAsTemplate(name: string, isCurrent?: () => boolean): Promise<void>; deleteTemplate(id: string, isCurrent?: () => boolean): Promise<void> };
  updates: { getCurrent(): { state: SettingsUpdateState; settings: SettingsUpdatePreferences; supported: boolean };
    updateSettings(patch: Partial<SettingsUpdatePreferences>): Promise<void>; check(): Promise<void>; download(): Promise<void>; install(): Promise<void>; openReleasePage(): Promise<void> };
  host: { appIconScope(): "none" | "running" | "installed"; getAppIcon(): Promise<"light" | "dark">;
    /** Whether this host updates itself at all; where not, there is no Updates section. */
    canAutoUpdate(): boolean;
    setAppIcon(icon: "light" | "dark"): Promise<"light" | "dark">; getAppVersion(): Promise<string> };
  navigation: NavigationService;
}
export interface SettingsController {
  getSnapshot(): SettingsSnapshot; subscribe(listener: () => void): () => void;
  /** Both typed callers and future untrusted transport enter the same validator. */
  dispatch(command: unknown): Promise<SettingsOutcome>;
  refresh(): void;
  /** Root adapter lifetime; cleanup invalidates async owners and unregisters guards. */
  connect(): () => void;
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const oneOf = (v: unknown, values: readonly string[]) => typeof v === "string" && values.includes(v);
const exact = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(o, key));
/** Reject extra keys, malformed identities, unknown fields, non-finite/out-of-range channels. */
export function isSettingsCommand(v: unknown): v is SettingsCommand {
  if (!record(v) || typeof v.kind !== "string") return false;
  const shape = (...keys: string[]) => exact(v, ["kind", ...keys]);
  const text = (key: string) => typeof v[key] === "string";
  const identity = () => text("draftId") && typeof v.revision === "number" && Number.isSafeInteger(v.revision) && v.revision >= 0;
  switch (v.kind) {
    case "back": case "reset-style": case "begin-preset": case "check-updates": case "download-update": case "install-update": case "open-releases": return shape();
    case "select-section": return shape("section") && oneOf(v.section, ["appearance", "diagram-style", "updates"]);
    case "set-appearance": return shape("mode") && oneOf(v.mode, ["system", "light", "dark"]);
    case "set-palette": return shape("paletteId") && text("paletteId");
    case "set-icon": return shape("icon") && oneOf(v.icon, ["light", "dark"]);
    case "apply-preset": case "delete-preset": return shape("presetId") && text("presetId");
    case "set-number": return shape("field", "value") && oneOf(v.field, Object.keys(NUMBER_RANGES)) && typeof v.value === "number" && Number.isFinite(v.value);
    case "set-font-family": return shape("value") && text("value");
    case "set-color": return shape("field", "value") && oneOf(v.field, COLOR_FIELDS) && text("value");
    case "begin-color": return shape("field") && oneOf(v.field, COLOR_FIELDS);
    case "set-update-preference": return shape("preference", "value") && oneOf(v.preference, ["autoCheck", "allowPrerelease"]) && typeof v.value === "boolean";
    case "commit-color": case "cancel-color": case "save-preset": case "cancel-preset": return shape("draftId", "revision") && identity();
    case "set-preset-name": return shape("draftId", "revision", "name") && identity() && text("name");
    case "preview-color": {
      if (!shape("draftId", "revision", "color") || !identity() || !record(v.color) || !exact(v.color, ["space", "value"])) return false;
      const c = v.color;
      if (c.space === "hex") return typeof c.value === "string";
      if (!record(c.value)) return false;
      const bounds = c.space === "rgb" ? { r: 255, g: 255, b: 255 } : c.space === "cmyk" ? { c: 100, m: 100, y: 100, k: 100 } : c.space === "hsv" ? { h: 360, s: 1, v: 1 } : null;
      return bounds !== null && exact(c.value, Object.keys(bounds)) && Object.entries(bounds).every(([key, max]) => {
        const n = (c.value as Record<string, unknown>)[key];
        return typeof n === "number" && Number.isFinite(n) && n >= 0 && (c.space === "hsv" && key === "h" ? n < max : n <= max);
      });
    }
    default: return false;
  }
}
const failure = (message: string): SettingsError => ({ code: "failed", message });
function freeze<T>(v: T): T {
  if (v && typeof v === "object") { Object.values(v).forEach(freeze); Object.freeze(v); }
  return v;
}
let controllerSequence = 0;
export function createSettingsController(d: SettingsDependencies): SettingsController {
  const controllerId = `settings-${++controllerSequence}`;
  let serial = 0, revision = 0, lifetime = 0;
  let section: SettingsSection = "appearance";
  let modal: SettingsSnapshot["modal"] = null, operation: SettingsSnapshot["operation"] = null;
  let suspendedPreset: SettingsPresetDraft | null = null;
  let error: SettingsError | null = null, updateError: SettingsError | null = null;
  let updateBusy = false;
  let icon: SettingsSnapshot["appearance"]["icon"] = { capability: d.host.appIconScope(), current: null, busy: false, error: null };
  let version: string | null = null;
  let wasActive = false;
  let snapshot: SettingsSnapshot;
  let fingerprint = "", previewFingerprint = "", previewRevision = 0;
  const listeners = new Set<() => void>();
  const id = () => `${controllerId}-${++serial}`;
  const result = (status: SettingsOutcome["status"], message?: string, navigation: NavigationResult | null = null): SettingsOutcome =>
    ({ status, error: message ? { code: status === "invalid" ? "invalid" : "failed", message } : null, navigation });
  const validateName = (name: string): SettingsPresetDraft["validation"] => !name.trim() ? "blank" : name.length > 120 ? "too-long" :
    d.style.getCurrent().templates.some((t) => t.name.toLowerCase() === name.trim().toLowerCase()) ? "duplicate" : null;
  const refresh = () => {
    const nav = d.navigation.getSnapshot();
    const active = nav.route === "/settings";
    if (active && !wasActive) section = "appearance";
    if (!active && wasActive) { cancelColor(); modal = null; suspendedPreset = null; }
    wasActive = active;
    const theme = d.theme.getCurrent(), style = d.style.getCurrent(), updates = d.updates.getCurrent();
    const resolved = resolveStyle(style.active.style);
    const colors = colorValues(resolved, style.active.boundary), numbers = numberValues(resolved);
    if (modal?.kind === "color") {
      modal = { ...modal, owned: modal.owned && modal.fieldRevision === d.style.fieldRevision(colorPath(modal.field)) };
    } else if (modal?.kind === "preset") modal = { ...modal, validation: validateName(modal.name) };
    if (suspendedPreset) suspendedPreset = { ...suspendedPreset, validation: validateName(suspendedPreset.name) };
    const previewKey = JSON.stringify([style.active, style.templates, theme.theme, theme.paletteId, d.theme.palettes]);
    if (previewKey !== previewFingerprint) { previewFingerprint = previewKey; previewRevision++; }
    const next: SettingsSnapshot = {
      schemaVersion: 1, controllerId, revision, active: nav.route === "/settings", section,
      navigation: { origin: nav.settingsOrigin, returnRoute: nav.settingsOrigin === "/diagram" ? "/diagram" : "/", busy: nav.busy },
      appearance: { mode: theme.appearanceMode, resolved: theme.theme, paletteId: theme.paletteId, palettes: d.theme.palettes, icon },
      style: { revision: style.revision, presetsLoading: !style.templatesReady, basePresetId: style.active.baseId, custom: style.active.custom, colors, numbers, fontFamily: resolved.text.fontFamily,
        boundary: style.active.boundary, ranges: { ...NUMBER_RANGES, minWidth: { ...NUMBER_RANGES.minWidth, max: numbers.maxWidth }, maxWidth: { ...NUMBER_RANGES.maxWidth, min: numbers.minWidth } },
        presets: style.templates.map((t) => ({ id: t.id, name: t.name, builtin: t.builtin === true })), preview: { revision: previewRevision, state: "renderer-required" } },
      updates: { version: version || updates.state.currentVersion, supported: updates.supported, state: updates.state, preferences: updates.settings,
        busy: updateBusy || updates.state.status === "checking" || updates.state.status === "downloading", error: updateError },
      modal, presetDraft: modal?.kind === "preset" ? modal : suspendedPreset, operation, error,
    };
    const key = JSON.stringify({ ...next, revision: 0 });
    if (key === fingerprint) return;
    fingerprint = key;
    // Copy before freezing: authoritative context objects must remain private.
    snapshot = freeze(JSON.parse(JSON.stringify({ ...next, revision: ++revision })) as SettingsSnapshot);
    listeners.forEach((listener) => listener());
  };
  const writeColor = (field: SettingsColorField, value: string) => {
    if (field === "boundary") d.style.updateBoundary({ groupStroke: value });
    else d.style.updateStyle(colorPatch(field, value));
  };
  const matching = (c: DraftIdentity, kind: "color" | "preset") => modal?.kind === kind && modal.id === c.draftId && modal.revision === c.revision;
  const cancelColor = () => {
    if (modal?.kind !== "color") return;
    if (modal.owned && modal.fieldRevision === d.style.fieldRevision(colorPath(modal.field)) && modal.current !== modal.original) writeColor(modal.field, modal.original);
    modal = suspendedPreset; suspendedPreset = null;
  };
  let iconRequest = 0;
  refresh();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    refresh,
    connect() {
      const owner = ++lifetime;
      const offNavigation = d.navigation.subscribe(refresh);
      const offGuard = d.navigation.registerGuard("settings", { revision: () => modal ? `${modal.id}:${modal.revision}` : operation?.id ?? null,
        blocked: () => d.navigation.getSnapshot().route === "/settings" && (modal !== null || operation !== null || icon.busy || updateBusy) });
      if (icon.capability !== "none") {
        const request = ++iconRequest;
        icon = { ...icon, busy: true }; refresh();
        void d.host.getAppIcon().then((current) => {
          if (owner === lifetime && request === iconRequest) { icon = { ...icon, current, busy: false, error: null }; refresh(); }
        }, () => { if (owner === lifetime && request === iconRequest) { icon = { ...icon, busy: false, error: failure("Could not read the app icon.") }; refresh(); } });
      }
      void d.host.getAppVersion().then((v) => { if (owner === lifetime) { version = v; refresh(); } }, () => {});
      return () => {
        offNavigation(); offGuard();
        if (owner === lifetime) { lifetime++; iconRequest++; cancelColor(); modal = null; suspendedPreset = null; operation = null; updateBusy = false; icon = { ...icon, busy: false }; refresh(); }
      };
    },
    async dispatch(input) {
      refresh();
      if (!isSettingsCommand(input)) return result("invalid", "Invalid Settings command payload.");
      const c = input;
      const owner = lifetime;
      if (["begin-preset", "save-preset", "delete-preset"].includes(c.kind) && snapshot.style.presetsLoading) return result("blocked");
      // A sheet owns interaction until explicitly completed or dismissed.
      if (modal && !["back", "preview-color", "commit-color", "cancel-color", "set-preset-name", "save-preset", "cancel-preset", ...(modal.kind === "preset" ? ["set-number", "set-font-family", "set-color", "apply-preset", "reset-style", "begin-color"] : [])].includes(c.kind)) return result("blocked");
      switch (c.kind) {
        case "back": {
          if (modal?.kind === "color") { cancelColor(); refresh(); return result("applied"); }
          if (modal?.kind === "preset") { modal = null; refresh(); return result("applied"); }
          const navigation = await d.navigation.request({ kind: "back" });
          return result(navigation === "stale" ? "stale" : ["blocked", "cancelled"].includes(navigation) ? "blocked" : navigation === "failed" ? "failed" : "applied", undefined, navigation);
        }
        case "select-section":
          if (c.section === "updates" && !d.host.canAutoUpdate()) return result("unsupported");
          section = c.section; break;
        case "set-appearance": d.theme.setAppearanceMode(c.mode); break;
        case "set-palette":
          if (!d.theme.palettes.some((p) => p.id === c.paletteId)) return result("invalid", "Unknown palette.");
          d.theme.setPaletteId(c.paletteId); break;
        case "set-icon": {
          if (icon.capability === "none") return result("unsupported");
          if (icon.busy) return result("blocked");
          if (icon.current === c.icon) return result("applied");
          const previous = icon.current, request = ++iconRequest;
          icon = { ...icon, current: c.icon, busy: true, error: null }; refresh();
          try {
            const current = await d.host.setAppIcon(c.icon);
            if (owner !== lifetime || request !== iconRequest) return result("stale");
            icon = { ...icon, current, busy: false };
          } catch {
            if (owner !== lifetime || request !== iconRequest) return result("stale");
            icon = { ...icon, current: previous, busy: false, error: failure("Could not change the app icon.") }; refresh();
            return result("failed", icon.error!.message);
          }
          break;
        }
        case "apply-preset":
          if (!d.style.getCurrent().templates.some((t) => t.id === c.presetId)) return result("invalid", "Unknown preset.");
          d.style.applyTemplate(c.presetId); break;
        case "reset-style": d.style.resetToBase(); break;
        case "set-number": {
          const bounds = snapshot.style.ranges[c.field];
          if (c.value < bounds.min || c.value > bounds.max) return result("invalid", "Value is outside the allowed range.");
          d.style.updateStyle(numberPatch(c.field, c.value)); break;
        }
        case "set-font-family":
          if (c.value.length > 200 || /[\u0000-\u001f]/.test(c.value)) return result("invalid", "Invalid font family.");
          d.style.updateStyle({ text: { fontFamily: c.value } }); break;
        case "set-color": {
          const hex = parseColorInput(c.value);
          if (!hex) return result("invalid", "Invalid color.");
          writeColor(c.field, hex); break;
        }
        case "begin-color": {
          if (modal?.kind === "preset") suspendedPreset = modal;
          const current = parseColorInput(snapshot.style.colors[c.field]) ?? "#000000";
          modal = { kind: "color", id: id(), revision: 0, field: c.field, label: COLOR_LABELS[c.field], original: current, current,
            rgb: hexToRgb(current), cmyk: hexToCmyk(current), hsv: hexToHsv(current), fieldRevision: d.style.fieldRevision(colorPath(c.field)), owned: true };
          break;
        }
        case "preview-color": {
          if (!matching(c, "color") || modal?.kind !== "color" || !modal.owned) return result("stale");
          const color = c.color;
          const hex = color.space === "hex" ? parseColorInput(color.value) : color.space === "rgb" ? rgbToHex(color.value) : color.space === "cmyk" ? cmykToHex(color.value) : hsvToHex(color.value);
          if (!hex) return result("invalid", "Invalid color.");
          const nextHsv = hexToHsv(hex);
          const hsv = color.space === "hsv" ? color.value : { ...nextHsv, h: nextHsv.s === 0 ? modal.hsv.h : nextHsv.h };
          writeColor(modal.field, hex);
          modal = { ...modal, revision: modal.revision + 1, current: hex, hsv, rgb: hexToRgb(hex), cmyk: hexToCmyk(hex), fieldRevision: d.style.fieldRevision(colorPath(modal.field)) };
          break;
        }
        case "commit-color": case "cancel-color": {
          if (!matching(c, "color") || modal?.kind !== "color") return result("stale");
          const owned = modal.owned;
          if (c.kind === "cancel-color") cancelColor(); else { modal = suspendedPreset; suspendedPreset = null; }
          refresh(); return result(owned ? "applied" : "stale");
        }
        case "begin-preset": modal = { kind: "preset", id: id(), revision: 0, name: "", validation: "blank", error: null }; break;
        case "set-preset-name":
          if (!matching(c, "preset") || modal?.kind !== "preset") return result("stale");
          modal = { ...modal, name: c.name, revision: modal.revision + 1, validation: validateName(c.name), error: null }; break;
        case "cancel-preset":
          if (!matching(c, "preset")) return result("stale");
          modal = null; break;
        case "save-preset": case "delete-preset": {
          if (operation) return result("blocked");
          if (c.kind === "save-preset" && (!matching(c, "preset") || modal?.kind !== "preset")) return result("stale");
          if (c.kind === "save-preset" && modal?.kind === "preset" && validateName(modal.name)) return result("invalid", "Enter a unique, nonblank preset name (up to 120 characters).");
          const preset = c.kind === "delete-preset" ? d.style.getCurrent().templates.find((t) => t.id === c.presetId) : null;
          if (c.kind === "delete-preset" && (!preset || preset.builtin)) return result("invalid", "Only user presets can be deleted.");
          const captured = modal;
          const styleRevision = d.style.getCurrent().revision;
          const op = { id: id(), kind: c.kind, targetId: c.kind === "delete-preset" ? c.presetId : captured!.id };
          operation = op; error = null;
          const isCurrent = () => owner === lifetime && operation === op && (c.kind === "delete-preset" || modal?.id === captured?.id && modal?.revision === captured?.revision);
          try {
            const pending = c.kind === "delete-preset" ? d.style.deleteTemplate(c.presetId, isCurrent) : d.style.saveAsTemplate((captured as SettingsPresetDraft).name.trim(), isCurrent);
            refresh();
            await pending;
            if (owner !== lifetime || operation !== op) return result("stale");
            const draftOwned = isCurrent();
            operation = null;
            if (!draftOwned) { refresh(); return result("stale"); }
            if (c.kind === "save-preset" && modal?.id === captured?.id && modal?.revision === captured?.revision) modal = null;
          } catch {
            if (owner !== lifetime || operation !== op) return result("stale");
            operation = null;
            const e = failure(c.kind === "save-preset" ? "Could not save the style preset." : "Could not delete the style preset.");
            if (c.kind === "delete-preset" && d.style.getCurrent().revision === styleRevision) error = e;
            else if (modal?.kind === "preset" && modal.id === captured?.id && modal.revision === captured?.revision) modal = { ...modal, error: e };
            refresh(); return result("failed", e.message);
          }
          break;
        }
        case "set-update-preference": case "check-updates": case "download-update": case "install-update": case "open-releases": {
          if (c.kind !== "open-releases" && !snapshot.updates.supported) return result("unsupported");
          if (updateBusy || c.kind === "check-updates" && snapshot.updates.busy) return result("blocked");
          if (c.kind === "download-update" && snapshot.updates.state.status !== "available" || c.kind === "install-update" && snapshot.updates.state.status !== "downloaded") return result("blocked");
          updateBusy = true; updateError = null; refresh();
          try {
            if (c.kind === "set-update-preference") await d.updates.updateSettings({ [c.preference]: c.value });
            else if (c.kind === "check-updates") await d.updates.check();
            else if (c.kind === "download-update") await d.updates.download();
            else if (c.kind === "install-update") await d.updates.install();
            else await d.updates.openReleasePage();
            if (owner !== lifetime) return result("stale");
            updateBusy = false;
          } catch {
            if (owner !== lifetime) return result("stale");
            updateBusy = false; updateError = failure("Could not complete the update action."); refresh(); return result("failed", updateError.message);
          }
          break;
        }
      }
      refresh(); return result("applied");
    },
  };
}
