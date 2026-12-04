// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useEditorDrafts, useDraftSnapshot } from "../context/EditorDraftContext";
import { useNavigation } from "../context/NavigationContext";
import { useTheme } from "../context/ThemeContext";
import { canMountEditorForms, mountEditorForms } from "../utils/desktop";
import { editorFormIdentity, nativeElementDraft } from "../platform/preludeEditorFormsContract";
import type { EditorForm, EditorFormsCommand, NativeEditorFormsSession, NativeEditorFormsState } from "../platform/preludeEditorFormsContract";
import type { DraftMeta } from "../application/editorDraft";
import type { ElementDraftSnapshot } from "../application/elementDraft";
type Close = { form: EditorForm; draftId: string; committedId: string | null };
const Context = createContext({ active: "", sheet: 0, subscribe: (_fn: (event: Close) => void): (() => void) => () => {} });
/** Root subscription and acquisition survive removal of any form DOM. */
export function NativeEditorFormsProvider({ children }: { children: ReactNode }) {
  const drafts = useEditorDrafts(), navigation = useNavigation();
  const route = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot).route;
  const { appearanceMode } = useTheme();
  const element = useDraftSnapshot(drafts.element), connection = useDraftSnapshot(drafts.connection), process = useDraftSnapshot(drafts.process);
  const selected: NativeEditorFormsState | null = element.open ? { form: "element", draft: nativeElementDraft(element), appearance: appearanceMode } : connection.open ? { form: "connection", draft: connection, appearance: appearanceMode } : process.open ? { form: "process", draft: process, appearance: appearanceMode } : null;
  const key = selected && route === "/diagram" ? editorFormIdentity(selected) : "";
  const latest = useRef(selected); latest.current = selected;
  const [active, setActive] = useState("");
  /** How far up the presented sheet reaches, in points; 0 while none is on screen. */
  const [sheet, setSheet] = useState(0);
  const [listeners] = useState(() => new Set<(event: Close) => void>());
  const pumpRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { pumpRef.current?.(); }, [element, connection, process, appearanceMode]);
  useLayoutEffect(() => {
    setActive(""); setSheet(0);
    if (!key || !canMountEditorForms() || !latest.current) return;
    let live = true, dirty = false, pumping = false;
    let session: NativeEditorFormsSession | null = null;
    const initial = latest.current;
    const presentation = (ack: { active: boolean; draftId: string; sheet: number }) => {
      if (!live) return;
      const shown = ack.active && ack.draftId === initial.draft.draftId;
      setActive(shown ? key : ""); setSheet(shown ? ack.sheet : 0);
    };
    const pump = async () => {
      dirty = true;
      if (!session || pumping) return;
      pumping = true;
      try {
        while (live && dirty && latest.current && editorFormIdentity(latest.current) === key) {
          dirty = false; presentation(await session.update(latest.current));
        }
      } catch { if (live) setActive(""); const failed = session; session = null; await failed?.dispose().catch(() => {}); }
      finally { pumping = false; }
    };
    pumpRef.current = () => { void pump(); };
    const onCommand = async (command: EditorFormsCommand) => {
      // Never manufacture/rebase the incoming intent. Controller checks the exact presented version.
      const outcome = command.form === "element" ? drafts.element.dispatch(command.intent) : command.form === "connection" ? drafts.connection.dispatch(command.intent) : drafts.process.dispatch(command.intent);
      const draft = command.form === "element" ? nativeElementDraft(outcome.state as ElementDraftSnapshot) : outcome.state;
      const state = { appearance: latest.current?.appearance ?? initial.appearance, form: command.form, draft } as NativeEditorFormsState;
      if (live && !outcome.state.open && ["applied", "cancelled"].includes(outcome.status)) listeners.forEach(fn => fn({ form: command.form, draftId: command.intent.draftId, committedId: command.form === "element" && command.intent.command.kind === "commit" ? drafts.element.getSnapshot().values.id.trim() : null }));
      return { status: outcome.status, state, error: null };
    };
    void mountEditorForms(initial, { onPresentation: presentation, onCommand: command => live ? onCommand(command) : Promise.resolve({ status: "stale", state: initial, error: null }) }).then(acquired => {
      if (!live) { void acquired?.dispose().catch(() => {}); return; }
      session = acquired; if (acquired) presentation(acquired.presentation);
      if (dirty) void pump();
    }).catch(() => { if (live) setActive(""); });
    return () => { live = false; pumpRef.current = null; void session?.dispose().catch(() => {}); };
  }, [key, drafts, listeners]);
  return <Context.Provider value={{ active: active === key ? active : "", sheet: active === key && key ? sheet : 0, subscribe: fn => { listeners.add(fn); return () => { listeners.delete(fn); }; } }}>{children}</Context.Provider>;
}
/**
 * How far up from the window's foot a native form's sheet reaches, in points, while one
 * is presented; 0 otherwise, and always 0 where forms are not native.
 */
export function useNativeFormSheet(): number {
  return useContext(Context).sheet;
}
/** Keep camera/focus callbacks in the existing canvas adapter, even while DOM is omitted. */
export function useNativeEditorForm(form: EditorForm, state: DraftMeta, onClose: () => void, onCommitted?: (id: string) => void) {
  const context = useContext(Context);
  const callbacks = useRef({ onClose, onCommitted }); callbacks.current = { onClose, onCommitted };
  useLayoutEffect(() => context.subscribe(event => {
    if (event.form !== form || event.draftId !== state.draftId) return;
    if (event.committedId !== null) callbacks.current.onCommitted?.(event.committedId);
    callbacks.current.onClose();
  }), [context.subscribe, form, state.draftId]);
  return state.open && context.active === editorFormIdentity({ form, draft: state });
}
