// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

interface DiagramStyleContextValue {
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
  saveAsTemplate: (name: string) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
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

  // Applied during render (idempotent module state) so the boundary styling is
  // in place before child effects draw the first diagram.
  useMemo(() => applyBoundaryToModule(active.boundary), [active.boundary]);

  useEffect(() => {
    persistActiveDiagramStyle(active);
  }, [active]);

  useEffect(() => {
    let cancelled = false;
    loadUserStyleTemplates().then((templates) => {
      if (!cancelled) setUserTemplates(templates);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const templates = useMemo(() => [...BUILTIN_STYLE_TEMPLATES, ...userTemplates], [userTemplates]);

  const applyTemplate = useCallback(
    (id: string) => {
      const template = templates.find((t) => t.id === id);
      if (!template) return;
      setActive({
        baseId: template.id,
        custom: false,
        style: structuredClone(template.style),
        boundary: { ...template.boundary },
      });
    },
    [templates],
  );

  const updateStyle = useCallback((patch: N2StyleInput) => {
    setActive((s) => ({ ...s, custom: true, style: mergeStyleInput(s.style, patch) }));
  }, []);

  const updateBoundary = useCallback((patch: Partial<BoundaryStyle>) => {
    setActive((s) => ({ ...s, custom: true, boundary: { ...s.boundary, ...patch } }));
  }, []);

  const saveAsTemplate = useCallback(
    async (name: string) => {
      const template: DiagramStyleTemplate = {
        id: generateStyleTemplateId(name, templates),
        name: name.trim(),
        style: structuredClone(active.style),
        boundary: { ...active.boundary },
      };
      await saveUserStyleTemplate(template);
      setUserTemplates((prev) => [...prev, template].sort((a, b) => a.name.localeCompare(b.name)));
      setActive((s) => ({ ...s, baseId: template.id, custom: false }));
    },
    [active, templates],
  );

  const deleteTemplate = useCallback(async (id: string) => {
    await deleteUserStyleTemplate(id);
    setUserTemplates((prev) => prev.filter((t) => t.id !== id));
    // Keep the current look, but it no longer matches a saved template
    setActive((s) => (s.baseId === id ? { ...s, baseId: "classic", custom: true } : s));
  }, []);

  const resetToBase = useCallback(() => {
    const template = templates.find((t) => t.id === active.baseId) ?? BUILTIN_STYLE_TEMPLATES[0];
    setActive({
      baseId: template.id,
      custom: false,
      style: structuredClone(template.style),
      boundary: { ...template.boundary },
    });
  }, [templates, active.baseId]);

  const resolved = useMemo(() => resolveStyle(active.style), [active.style]);

  const value = useMemo(
    () => ({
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
