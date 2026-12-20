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

import { useEffect, useMemo, useRef, useState } from "react";
import type { N2Template } from "mdo-n2";
import type { DocumentVersion } from "../application/document";
import { templateDTO } from "../application/catalog";
import { libraryMutations } from "../application/libraryMutations";
import { validateTemplateValues, wireTemplateValues } from "../application/templateValues";
import type { TemplateValues } from "../application/templateValues";
import { useNavigation, useNavigationGuard } from "../context/NavigationContext";
import { useDiagram } from "../context/DiagramContext";
import { useTheme } from "../context/ThemeContext";
import { useNativeTypes } from "../hooks/useNativeTypes";
import { useTemplateLibrary } from "../hooks/useTemplateLibrary";

/** One walk of the element tree yields every type's instance count. */
function countInstances(disciplines: { templateId?: string; children: any[] }[]): Map<string, number> {
  const counts = new Map<string, number>();
  const walk = (elems: { templateId?: string; children: any[] }[]) => {
    for (const el of elems) {
      if (el.templateId) counts.set(el.templateId, (counts.get(el.templateId) ?? 0) + 1);
      walk(el.children);
    }
  };
  walk(disciplines);
  return counts;
}

const EMPTY_VALUES: TemplateValues = { name: "", type: "explicit", inputs: [], outputs: [] };
const STALE_DOCUMENT = "The diagram changed. Cancel and reopen this type before applying changes.";

interface NativeDiagramTypesProps {
  /** Told whether the native screen is presenting, so the page around it can step its own DOM aside. */
  onActiveChange?: (active: boolean) => void;
}

/**
 * The open diagram's element types on the native Types screen (`NativeTypes/`).
 * Renders nothing: on desktop and iPad the Library's "This Diagram" tab is the
 * screen for them, and this controller only drives the phone's native one,
 * whose transport falls back by never presenting where it is unavailable.
 *
 * The native form knows a type's name, kind and ports. Edits it commits leave
 * the type's origin, authors, license and versions as they are, and saving a
 * type to the library carries all of it through the Library's write queue.
 */
export default function NativeDiagramTypes(props: NativeDiagramTypesProps) {
  const diagram = useDiagram();
  return <NativeDiagramTypesController key={diagram.documentId ?? "empty"} {...props} />;
}

function NativeDiagramTypesController({ onActiveChange }: NativeDiagramTypesProps) {
  const navigation = useNavigation();
  const diagram = useDiagram();
  const { n2Data, addTemplate, updateTemplate, removeTemplate } = diagram;
  const { appearanceMode } = useTheme();
  const { savedIds, refresh: refreshSaved } = useTemplateLibrary();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const draftTarget = useRef<{ key: string; document: DocumentVersion } | null>(null);
  const [addValues, setAddValues] = useState<TemplateValues | null>(null);
  const [editing, setEditing] = useState<{ id: string; values: TemplateValues } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; instanceCount: number } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const templates = n2Data?.templates ?? [];
  const detail = templates.find((t) => t.id === detailId) ?? null;
  const instanceCounts = useMemo(() => countInstances(n2Data?.disciplines ?? []), [n2Data]);

  const draftStillCurrent = () => {
    if (!draftTarget.current || diagram.isDocumentCurrent(draftTarget.current.document)) return true;
    setError(STALE_DOCUMENT);
    return false;
  };

  const handleDelete = (id: string, name: string) => {
    const instanceCount = instanceCounts.get(id) ?? 0;
    if (instanceCount > 0) setConfirmDelete({ id, name, instanceCount });
    else removeTemplate(id);
  };

  // Through the Library's queue, so a type saved here and an edit on the
  // native Library cannot write over each other. Its metadata goes with it.
  const saveToLibrary = async (template: N2Template) => {
    if (busyRef.current) return;
    const expected = diagram.getDocumentState();
    if (!expected) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await libraryMutations.execute(
        { kind: "storeDiagramType", template: templateDTO(template) },
        () => mounted.current && diagram.isDocumentCurrent(expected),
      );
      if (!mounted.current) return;
      if (result.error) setError(result.error);
      void refreshSaved();
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  useNavigationGuard("types", {
    revision: () => null,
    blocked: () => busyRef.current || !!(addValues || editing || confirmDelete || detail),
  });

  const documentState = diagram.getDocumentState();
  const draftKey = editing ? `edit:${editing.id}` : addValues ? "add" : confirmDelete ? `delete:${confirmDelete.id}` : null;
  if (draftTarget.current?.key !== draftKey) {
    draftTarget.current = draftKey && documentState
      ? { key: draftKey, document: { documentId: documentState.documentId, revision: documentState.revision } }
      : null;
  }
  const form = editing ? { id: editing.id, values: editing.values } : addValues ? { id: null, values: addValues } : null;
  const formErrors = form
    ? validateTemplateValues(form.values, templates.filter((t) => t.id !== form.id).map((t) => t.name))
    : [];
  if (form && draftTarget.current && !diagram.isDocumentCurrent(draftTarget.current.document)) formErrors.push(STALE_DOCUMENT);

  const native = useNativeTypes(
    {
      surfaceId: documentState?.documentId ?? "empty",
      document: documentState ? { documentId: documentState.documentId, revision: documentState.revision } : null,
      appearance: appearanceMode,
      // The wire shape is a type's name, kind and ports; its provenance and versions stay here.
      templates: templates.map((t) => ({
        id: t.id,
        ...wireTemplateValues(t),
        instances: instanceCounts.get(t.id) ?? 0,
        saved: savedIds.has(t.id),
      })),
      detailId: detail?.id ?? null,
      form: form ? { ...form, errors: formErrors } : null,
      deletion: confirmDelete,
      busy,
      error,
    },
    async ({ document: expected, action }) => {
      if (!diagram.isDocumentCurrent(expected)) return { status: "stale", error: null };
      if (busyRef.current) return { status: "blocked", error: null };
      setError(null);
      switch (action.kind) {
        case "cancel":
          setAddValues(null);
          setEditing(null);
          setConfirmDelete(null);
          setDetailId(null);
          return { status: "cancelled", error: null };
        case "setValues":
          if (!form) return { status: "stale", error: null };
          if (editing) setEditing({ ...editing, values: wireTemplateValues(action.values) });
          else setAddValues(wireTemplateValues(action.values));
          break;
        case "commit": {
          if (!form) return { status: "stale", error: null };
          if (formErrors.length) return { status: "invalid", error: formErrors.join(". ") };
          if (!draftStillCurrent()) return { status: "stale", error: null };
          const v = form.values;
          // No metadata argument: the type keeps the provenance and versions it has.
          if (editing) updateTemplate(editing.id, v.name.trim(), v.type, v.inputs, v.outputs);
          else addTemplate(v.name.trim(), v.type, v.inputs, v.outputs);
          setEditing(null);
          setAddValues(null);
          break;
        }
        case "confirmDelete":
          if (!confirmDelete || !draftStillCurrent()) return { status: "stale", error: null };
          removeTemplate(confirmDelete.id);
          setConfirmDelete(null);
          break;
        case "back": {
          if (form || confirmDelete || detail) return { status: "blocked", error: null };
          const status = await navigation.request({ kind: "back" });
          return { status: status === "committed" ? "applied" : status, error: null };
        }
        case "add":
          if (form || confirmDelete) return { status: "blocked", error: null };
          setDetailId(null);
          setAddValues(EMPTY_VALUES);
          break;
        default: {
          const template = diagram.getCurrentModel()?.templates.find((t) => t.id === action.id);
          if (!template) return { status: "stale", error: null };
          if (form || confirmDelete) return { status: "blocked", error: null };
          if (action.kind === "detail") setDetailId(template.id);
          if (action.kind === "edit") {
            setDetailId(null);
            setEditing({ id: template.id, values: wireTemplateValues(template) });
          }
          if (action.kind === "delete") {
            setDetailId(null);
            handleDelete(template.id, template.name);
          }
          if (action.kind === "save") await saveToLibrary(template);
        }
      }
      return { status: "applied", error: null };
    },
  );

  useEffect(() => {
    onActiveChange?.(native.active);
  }, [native.active, onActiveChange]);
  useEffect(() => () => onActiveChange?.(false), [onActiveChange]);

  // A hardware keyboard reaches the page, not the native screen: its keys act
  // on the same state the native screen shows.
  useEffect(() => {
    if (!native.active) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (busyRef.current || addValues || editing || confirmDelete || detail) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") void navigation.request({ kind: "back" });
      if (e.key === "n") setAddValues(EMPTY_VALUES);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [native.active, navigation, addValues, editing, confirmDelete, detail]);

  return null;
}
