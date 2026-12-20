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

import { isSettingsCommand } from "../application/settings";
import type { SettingsCommand, SettingsOutcome, SettingsSnapshot } from "../application/settings";
import { COLOR_FIELDS, NUMBER_RANGES } from "../application/settingsFields";
export interface SettingsPreviewRequest { kind: "preview"; subject: string; previewRevision: number; width: number; height: number }
export type NativeSettingsCommand = SettingsCommand | SettingsPreviewRequest;
export interface SettingsPreviewAsset { subject: string; previewRevision: number; width: number; height: number; png: string | null }
export interface NativeSettingsResult { outcome: SettingsOutcome; snapshot: SettingsSnapshot; preview: SettingsPreviewAsset | null }
export interface SettingsPresentation { ownerId: string; revision: number; active: boolean }
export interface SettingsMutation { ownerId: string; revision: number; state: SettingsSnapshot }
export interface SettingsRequest { ownerId: string; controllerId: string; requestId: string; stateRevision: number; command: NativeSettingsCommand }
export interface SettingsResultEnvelope { ownerId: string; requestId: string; result: NativeSettingsResult }
export interface NativeSettingsSession { presentation: SettingsPresentation; update(state: SettingsSnapshot): Promise<SettingsPresentation>; dispose(): Promise<void> }
export interface NativeSettingsCallbacks { onPresentation(value: SettingsPresentation): void; onCommand(command: NativeSettingsCommand): Promise<NativeSettingsResult> }
export type MountNativeSettings = (state: SettingsSnapshot, callbacks: NativeSettingsCallbacks) => Promise<NativeSettingsSession | null>;
type Check = (v: unknown) => boolean;
const str = (max = 4096): Check => v => typeof v === "string" && v.length <= max;
export const settingsUUID: Check = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const num: Check = v => typeof v === "number" && Number.isFinite(v);
const integer: Check = v => Number.isSafeInteger(v) && (v as number) >= 0;
const bool: Check = v => typeof v === "boolean";
const one = (...values: (string | number)[]): Check => v => values.includes(v as string | number);
const nullable = (check: Check): Check => v => v === null || check(v);
const array = (check: Check, max: number): Check => v => Array.isArray(v) && v.length <= max && Array.from(v).every(check);
const shape = (fields: Record<string, Check>): Check => v => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === Object.keys(fields).length && Object.entries(fields).every(([k, check]) => Object.prototype.hasOwnProperty.call(v, k) && check((v as Record<string, unknown>)[k]));
const ramp = (keys: number[]) => shape(Object.fromEntries(keys.map(k => [k, str(128)])));
const error = nullable(shape({ code: one("invalid", "failed"), message: str(65536) }));
const preset = shape({ kind: one("preset"), id: str(), revision: integer, name: str(), validation: nullable(one("blank", "duplicate", "too-long")), error });
const color = shape({ kind: one("color"), id: str(), revision: integer, field: one(...COLOR_FIELDS), label: str(), original: str(128), current: str(128), rgb: shape({ r: num, g: num, b: num }), cmyk: shape({ c: num, m: num, y: num, k: num }), hsv: shape({ h: num, s: num, v: num }), fieldRevision: str(), owned: bool });
const mode = one("system", "light", "dark");
const tones = shape({ chrome: ramp([950,900,800,700,600,400,300,200,100]), accent: ramp([600,500,400,300]), accentForeground: str(128) });
const updateState = shape({ status: one("idle", "checking", "available", "downloading", "downloaded", "up-to-date", "unavailable", "error", "unsupported"), currentVersion: str(), availableVersion: nullable(str()), releaseName: nullable(str()), releaseNotes: nullable(str(1000000)), releaseDate: nullable(str()), percent: num, transferred: num, total: num, bytesPerSecond: num, message: nullable(str(65536)), trigger: nullable(one("auto", "manual")), checkedAt: nullable(num) });
export const isSettingsSnapshot: (v: unknown) => v is SettingsSnapshot = shape({
  schemaVersion: one(1), controllerId: str(128), revision: integer, active: bool, section: one("appearance", "diagram-style", "updates"),
  navigation: shape({ origin: nullable(one("/diagram")), returnRoute: one("/", "/diagram"), busy: bool }),
  appearance: shape({ mode, resolved: one("light", "dark"), paletteId: str(), palettes: array(shape({ id: str(), label: str(), modes: shape({ light: tones, dark: tones }) }), 128), icon: shape({ capability: one("none", "running", "installed"), current: nullable(one("light", "dark")), busy: bool, error }) }),
  style: shape({ revision: integer, basePresetId: str(), custom: bool, presetsLoading: bool, colors: shape(Object.fromEntries(COLOR_FIELDS.map(k => [k, str(128)]))), numbers: shape(Object.fromEntries(Object.keys(NUMBER_RANGES).map(k => [k, num]))), fontFamily: str(), boundary: shape({ groupStroke: str(128), groupDash: str(128) }), ranges: shape(Object.fromEntries(Object.keys(NUMBER_RANGES).map(k => [k, shape({ min: num, max: num, step: num })]))), presets: array(shape({ id: str(), name: str(), builtin: bool }), 10000), preview: shape({ revision: integer, state: one("renderer-required") }) }),
  updates: shape({ version: str(), supported: bool, state: updateState, preferences: shape({ autoCheck: bool, allowPrerelease: bool }), busy: bool, error }),
  modal: nullable(v => preset(v) || color(v)), presetDraft: nullable(preset), operation: nullable(shape({ id: str(), kind: one("save-preset", "delete-preset"), targetId: str() })), error,
}) as (v: unknown) => v is SettingsSnapshot;
export function isNativeSettingsCommand(v: unknown): v is NativeSettingsCommand {
  return isSettingsCommand(v) || shape({ kind: one("preview"), subject: str(), previewRevision: integer, width: v => Number.isInteger(v) && (v as number) >= 64 && (v as number) <= 1024, height: v => Number.isInteger(v) && (v as number) >= 64 && (v as number) <= 768 })(v);
}
export const isSettingsPresentation = (v: unknown): v is SettingsPresentation => shape({ ownerId: settingsUUID, revision: v => integer(v) && (v as number) > 0, active: bool })(v);
export const isSettingsRequest = (v: unknown): v is SettingsRequest => shape({ ownerId: settingsUUID, controllerId: str(128), requestId: settingsUUID, stateRevision: integer, command: isNativeSettingsCommand })(v);
/** PNG signature and bounded base64 only; URLs, paths, markup never cross this boundary. */
export const isSettingsPNG = (v: unknown): v is string => typeof v === "string" && v.length <= 2_000_000 && /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(v);
export const isNativeSettingsResult = (v: unknown): v is NativeSettingsResult => shape({ outcome: shape({ status: one("applied", "invalid", "blocked", "unsupported", "stale", "failed"), error, navigation: nullable(one("committed", "unchanged", "blocked", "cancelled", "stale", "failed")) }), snapshot: isSettingsSnapshot, preview: nullable(shape({ subject: str(), previewRevision: integer, width: integer, height: integer, png: nullable(isSettingsPNG) })) })(v);
