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

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { resolveStyle } from "mdo-n2";
import type { N2Style, N2StyleInput } from "mdo-n2";
import { DEFAULT_DIAGRAM_STYLE, setDiagramStyle } from "../utils/diagramStyle";
import {
  BUILTIN_STYLE_TEMPLATES,
  deleteUserStyleTemplate,
  generateStyleTemplateId,
  loadActiveDiagramStyle,
  loadUserStyleTemplates,
  mergeStyleInput,
  persistActiveDiagramStyle,
  saveUserStyleTemplate,
} from "../utils/styleTemplates";
import type { ActiveDiagramStyle, BoundaryStyle, DiagramStyleTemplate } from "../utils/styleTemplates";

export interface DiagramStyleContextValue {
  getCurrent: () => { active: ActiveDiagramStyle; templates: DiagramStyleTemplate[]; revision: number; templatesReady: boolean };
  fieldRevision: (path: string) => string;
  /** Sparse overrides fed to N2Data.style before every render. */
  styleInput: N2StyleInput;
  /** The overrides resolved onto mdo-n2 defaults, for displaying current values. */
  resolved: N2Style;
  boundary: BoundaryStyle;
  /** Built-in presets followed by the user's saved templates. */
  templates: DiagramStyleTemplate[];
  /** Id of the template the current style came from. */
  baseTemplateId: string;
  /** True once the style has been edited away from its base template. */
  isCustom: boolean;
  applyTemplate: (id: string) => void;
  updateStyle: (patch: N2StyleInput) => void;
  updateBoundary: (patch: Partial<BoundaryStyle>) => void;
  saveAsTemplate: (name: string, isCurrent?: () => boolean) => Promise<void>;
  deleteTemplate: (id: string, isCurrent?: () => boolean) => Promise<void>;
  /** Discards edits, re-applying the base template. */
  resetToBase: () => void;
}

const DiagramStyleContext = createContext<DiagramStyleContextValue | null>(null);

/** Pushes the boundary styling into the diagramStyle module singleton. */
function applyBoundaryToModule(boundary: BoundaryStyle): void {
  setDiagramStyle({
    ...DEFAULT_DIAGRAM_STYLE,
    container: { groupStroke: boundary.groupStroke, groupDash: boundary.groupDash },
  });
}

export function DiagramStyleProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveDiagramStyle>(loadActiveDiagramStyle);
  const [userTemplates, setUserTemplates] = useState<DiagramStyleTemplate[]>([]);

  const current = useRef({ active, templates: [...BUILTIN_STYLE_TEMPLATES, ...userTemplates], revision: 0, templatesReady: false });
  const deletedIds = useRef(new Set<string>());
  const epoch = useRef(0);
  const fields = useRef<Record<string, number>>({});
  const getCurrent = useCallback(() => current.current, []);
  const fieldRevision = useCallback((path: string) => `${epoch.current}:${fields.current[path] ?? 0}`, []);
  const replaceActive = useCallback((next: ActiveDiagramStyle, paths?: string[]) => {
    if (paths) for (const path of paths) fields.current[path] = (fields.current[path] ?? 0) + 1;
    else epoch.current++;
    current.current = { ...current.current, active: next, revision: current.current.revision + 1 };
    setActive(next);
  }, []);
  const replaceTemplates = useCallback((next: DiagramStyleTemplate[]) => {
    current.current = { ...current.current, templates: [...BUILTIN_STYLE_TEMPLATES, ...next] };
    setUserTemplates(next);
  }, []);

  // Applied during render (idempotent module state) so the boundary styling is
  // in place before child effects draw the first diagram.
  useMemo(() => applyBoundaryToModule(active.boundary), [active.boundary]);

  useEffect(() => {
    persistActiveDiagramStyle(active);
  }, [active]);

  useEffect(() => {
    let cancelled = false;
    loadUserStyleTemplates().then((templates) => {
      if (!cancelled) {
        const merged = new Map(templates.filter((t) => !deletedIds.current.has(t.id)).map((t) => [t.id, t]));
        for (const t of current.current.templates) if (!t.builtin) merged.set(t.id, t);
        current.current = { ...current.current, templatesReady: true };
        replaceTemplates([...merged.values()].sort((a, b) => a.name.localeCompare(b.name)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [replaceTemplates]);

  const templates = useMemo(() => [...BUILTIN_STYLE_TEMPLATES, ...userTemplates], [userTemplates]);

  const applyTemplate = useCallback((id: string) => {
    const template = current.current.templates.find((t) => t.id === id);
    if (!template) return;
    replaceActive({ baseId: template.id, custom: false, style: structuredClone(template.style), boundary: { ...template.boundary } });
  }, [replaceActive]);

  const updateStyle = useCallback((patch: N2StyleInput) => {
    const paths: string[] = [];
    const visit = (value: object, prefix = "") => {
      for (const [key, child] of Object.entries(value)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (child && typeof child === "object") visit(child, path);
        else paths.push(path);
      }
    };
    visit(patch);
    const s = current.current.active;
    replaceActive({ ...s, custom: true, style: mergeStyleInput(s.style, patch) }, paths);
  }, [replaceActive]);

  const updateBoundary = useCallback((patch: Partial<BoundaryStyle>) => {
    const s = current.current.active;
    replaceActive({ ...s, custom: true, boundary: { ...s.boundary, ...patch } }, Object.keys(patch).map((key) => `boundary.${key}`));
  }, [replaceActive]);

  const saveAsTemplate = useCallback(async (name: string, isCurrent: () => boolean = () => true) => {
    const captured = current.current;
    const template: DiagramStyleTemplate = {
      id: generateStyleTemplateId(name, captured.templates), name: name.trim(),
      style: structuredClone(captured.active.style), boundary: { ...captured.active.boundary },
    };
    await saveUserStyleTemplate(template);
    replaceTemplates([...current.current.templates.filter((t) => !t.builtin), template].sort((a, b) => a.name.localeCompare(b.name)));
    // A saved preset exists even if editing continued, but only the captured
    // revision can be acknowledged as matching it.
    if (isCurrent() && current.current.revision === captured.revision) {
      replaceActive({ ...captured.active, baseId: template.id, custom: false });
    }
  }, [replaceActive, replaceTemplates]);

  const deleteTemplate = useCallback(async (id: string, isCurrent: () => boolean = () => true) => {
    const captured = current.current;
    await deleteUserStyleTemplate(id);
    deletedIds.current.add(id);
    replaceTemplates(current.current.templates.filter((t) => !t.builtin && t.id !== id));
    if (isCurrent() && current.current.revision === captured.revision && captured.active.baseId === id) {
      replaceActive({ ...captured.active, baseId: "classic", custom: true });
    }
  }, [replaceActive, replaceTemplates]);

  const resetToBase = useCallback(() => {
    const s = current.current;
    applyTemplate(s.templates.find((t) => t.id === s.active.baseId)?.id ?? BUILTIN_STYLE_TEMPLATES[0].id);
  }, [applyTemplate]);

  const resolved = useMemo(() => resolveStyle(active.style), [active.style]);

  const value = useMemo(
    () => ({
      getCurrent,
      fieldRevision,
      styleInput: active.style,
      resolved,
      boundary: active.boundary,
      templates,
      baseTemplateId: active.baseId,
      isCustom: active.custom,
      applyTemplate,
      updateStyle,
      updateBoundary,
      saveAsTemplate,
      deleteTemplate,
      resetToBase,
    }),
    [active, resolved, templates, applyTemplate, updateStyle, updateBoundary, saveAsTemplate, deleteTemplate, resetToBase],
  );

  return <DiagramStyleContext.Provider value={value}>{children}</DiagramStyleContext.Provider>;
}

/** The style in force, or null outside a provider — for leaf components that only read a color. */
export function useOptionalDiagramStyle(): DiagramStyleContextValue | null {
  return useContext(DiagramStyleContext);
}

export function useDiagramStyle(): DiagramStyleContextValue {
  const ctx = useContext(DiagramStyleContext);
  if (!ctx) throw new Error("useDiagramStyle must be used within a DiagramStyleProvider");
  return ctx;
}
