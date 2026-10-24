// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import { exact, string, index, bool, kind } from "../application/editorDraft";
import { editorUUID, isEditorPresentation } from "./preludeEditorContract";
import type { EditorPresentation } from "./preludeEditorContract";
export interface HomeShelfRow { id: string; name: string; detail: string; status: "loading" | "ready" | "empty" | "missing"; preview: string | null }
export interface NativeHomeShelfState {
  surfaceId: string; revision: number; appearance: "light" | "dark" | "system";
  crash: { message: string; canSave: boolean; saved: string | null; saveError: string | null } | null;
  recent: HomeShelfRow[]; recovery: HomeShelfRow[]; loading: boolean; busy: boolean;
  error: { title: string; message: string; detail: string } | null;
}
export type HomeShelfAction = { kind: "open" | "restore" | "discard"; id: string } | { kind: "dismissError" | "saveCopy" | "home" | "reload" };
export interface HomeShelfCommand { surfaceId: string; revision: number; action: HomeShelfAction }
export type HomeShelfPresentation = EditorPresentation;
export interface HomeShelfMutation { ownerId: string; revision: number; state: NativeHomeShelfState }
export interface HomeShelfRequest { ownerId: string; requestId: string; command: HomeShelfCommand }
export interface HomeShelfResult { status: "applied" | "unchanged" | "blocked" | "stale" | "cancelled" | "failed" | "invalid"; error: string | null; state: NativeHomeShelfState }
export interface HomeShelfCompletion { ownerId: string; requestId: string; result: HomeShelfResult }
export interface NativeHomeShelfSession { presentation: HomeShelfPresentation; update(state: NativeHomeShelfState): Promise<HomeShelfPresentation>; dispose(): Promise<void> }
export type MountNativeHomeShelf = (state: NativeHomeShelfState, callbacks: { onPresentation(value: HomeShelfPresentation): void; onCommand(command: HomeShelfCommand): Promise<HomeShelfResult> }) => Promise<NativeHomeShelfSession | null>;
type Check = (v: unknown) => boolean;
const shape = (fields: Record<string, Check>): Check => v => exact(v, fields);
const nullable = (check: Check): Check => v => v === null || check(v);
const array = (check: Check): Check => v => Array.isArray(v) && v.length <= 1000 && Array.from(v).every(check);
const row = shape({ id: string, name: string, detail: string, status: kind("loading", "ready", "empty", "missing"), preview: nullable(v => typeof v === "string" && v.length <= 2_000_000 && /^[A-Za-z0-9+/=]+$/.test(v)) });
export const isNativeHomeShelfState = (v: unknown): v is NativeHomeShelfState => shape({ surfaceId: string, revision: index, appearance: kind("light", "dark", "system"), crash: nullable(shape({ message: string, canSave: bool, saved: nullable(string), saveError: nullable(string) })), recent: array(row), recovery: array(row), loading: bool, busy: bool, error: nullable(shape({ title: string, message: string, detail: string })) })(v) && JSON.stringify(v).length <= 4_000_000;
export function isHomeShelfAction(v: unknown): v is HomeShelfAction {
  const k = (v as HomeShelfAction | null)?.kind;
  if (k && ["dismissError", "saveCopy", "home", "reload"].includes(k)) return shape({ kind: kind(k) })(v);
  return !!k && ["open", "restore", "discard"].includes(k) && shape({ kind: kind(k), id: string })(v);
}
export const isHomeShelfCommand = (v: unknown): v is HomeShelfCommand => shape({ surfaceId: string, revision: index, action: isHomeShelfAction })(v);
export const isHomeShelfPresentation = isEditorPresentation;
export const isHomeShelfRequest = (v: unknown): v is HomeShelfRequest => shape({ ownerId: editorUUID, requestId: editorUUID, command: isHomeShelfCommand })(v);
export const isHomeShelfResult = (v: unknown): v is HomeShelfResult => shape({ status: kind("applied", "unchanged", "blocked", "stale", "cancelled", "failed", "invalid"), error: nullable(string), state: isNativeHomeShelfState })(v);
