import { createContext, useContext, useState, useCallback } from "react";
import type { ReactNode } from "react";
import { N2Data, N2Element, N2Template } from "mdo-n2";

function cloneN2Data(original: N2Data): N2Data {
  return Object.assign(new N2Data(), original);
}

interface DiagramContextValue {
  n2Data: N2Data | null;
  setN2Data: (data: N2Data | null) => void;
  addElement: (name: string, id: string, type: string, index?: number, inputs?: string[], outputs?: string[], templateId?: string) => void;
  removeElement: (index: number) => void;
  updateElement: (index: number, name: string, id: string, type: string, inputs?: string[], outputs?: string[]) => void;
  addConnection: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  /** Adds the connection, creating the output/input variables if they don't exist yet */
  addConnectionAutoVars: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  removeConnection: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  updateConnection: (oldSourceId: string, oldTargetId: string, oldOutput: string, oldInput: string, newSourceId: string, newTargetId: string, newOutput: string, newInput: string) => void;
  addProcess: (steps: string[], arrow?: boolean) => void;
  removeProcess: (index: number) => void;
  updateProcess: (index: number, steps: string[], arrow?: boolean) => void;
  addTemplate: (name: string, type: string, inputs: string[], outputs: string[]) => void;
  updateTemplate: (templateId: string, name: string, type: string, inputs: string[], outputs: string[]) => void;
  removeTemplate: (templateId: string) => void;
  unlinkElement: (elementId: string) => void;
}

const DiagramContext = createContext<DiagramContextValue | null>(null);

function generateTemplateId(name: string, existing: N2Template[]): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const ids = new Set(existing.map((t) => t.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

function findAllElements(disciplines: N2Element[]): N2Element[] {
  const result: N2Element[] = [];
  const walk = (elems: N2Element[]) => {
    for (const el of elems) {
      result.push(el);
      walk(el.children);
    }
  };
  walk(disciplines);
  return result;
}

export function DiagramProvider({ children }: { children: ReactNode }) {
  const [n2Data, setN2Data] = useState<N2Data | null>(null);

  const addElement = useCallback(
    (name: string, id: string, type: string, index?: number, inputs?: string[], outputs?: string[], templateId?: string) => {
      const current = n2Data ?? new N2Data();
      const elem = new N2Element(name, id, type);
      if (templateId) elem.templateId = templateId;
      if (inputs) inputs.forEach((v) => elem.addInput(v));
      if (outputs) outputs.forEach((v) => elem.addOutput(v));
      if (index !== undefined && index >= 0 && index <= current.disciplines.length) {
        current.disciplines.splice(index, 0, elem);
      } else {
        current.disciplines.push(elem);
      }
      setN2Data(cloneN2Data(current));
    },
    [n2Data],
  );

  const removeElement = useCallback(
    (index: number) => {
      if (!n2Data || index < 0 || index >= n2Data.disciplines.length) return;
      n2Data.disciplines.splice(index, 1);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const updateElement = useCallback(
    (index: number, name: string, id: string, type: string, inputs?: string[], outputs?: string[]) => {
      if (!n2Data || index < 0 || index >= n2Data.disciplines.length) return;
      const elem = n2Data.disciplines[index];
      elem.name = name;
      elem.id = id;
      elem.type = type;
      if (inputs) {
        [...elem.inputs].forEach((v) => elem.removeInput(v));
        inputs.forEach((v) => elem.addInput(v));
      }
      if (outputs) {
        [...elem.outputs].forEach((v) => elem.removeOutput(v));
        outputs.forEach((v) => elem.addOutput(v));
      }
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const addConnection = useCallback(
    (sourceId: string, targetId: string, outputName: string, inputName: string) => {
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const source = allElems.find((e) => e.id === sourceId);
      if (!source) return;
      source.addConnection(targetId, outputName, inputName);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const addConnectionAutoVars = useCallback(
    (sourceId: string, targetId: string, outputName: string, inputName: string) => {
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const source = allElems.find((e) => e.id === sourceId);
      const target = allElems.find((e) => e.id === targetId);
      if (!source || !target) return;
      source.addOutput(outputName);
      target.addInput(inputName);
      source.addConnection(targetId, outputName, inputName);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const removeConnection = useCallback(
    (sourceId: string, targetId: string, outputName: string, inputName: string) => {
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const source = allElems.find((e) => e.id === sourceId);
      if (!source) return;
      source.removeConnection(targetId, outputName, inputName);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const updateConnection = useCallback(
    (oldSourceId: string, oldTargetId: string, oldOutput: string, oldInput: string, newSourceId: string, newTargetId: string, newOutput: string, newInput: string) => {
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const oldSource = allElems.find((e) => e.id === oldSourceId);
      if (oldSource) oldSource.removeConnection(oldTargetId, oldOutput, oldInput);
      const newSource = allElems.find((e) => e.id === newSourceId);
      if (newSource) newSource.addConnection(newTargetId, newOutput, newInput);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const addProcess = useCallback(
    (steps: string[], arrow?: boolean) => {
      const current = n2Data ?? new N2Data();
      current.addProcess(steps, arrow);
      setN2Data(cloneN2Data(current));
    },
    [n2Data],
  );

  const removeProcess = useCallback(
    (index: number) => {
      if (!n2Data || index < 0 || index >= n2Data.processes.length) return;
      n2Data.processes.splice(index, 1);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const updateProcess = useCallback(
    (index: number, steps: string[], arrow?: boolean) => {
      if (!n2Data || index < 0 || index >= n2Data.processes.length) return;
      n2Data.processes[index] = { steps, arrow };
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const addTemplate = useCallback(
    (name: string, type: string, inputs: string[], outputs: string[]) => {
      const current = n2Data ?? new N2Data();
      const id = generateTemplateId(name, current.templates);
      const tmpl = new N2Template(id, name, type);
      tmpl.inputs = [...inputs];
      tmpl.outputs = [...outputs];
      current.templates.push(tmpl);
      setN2Data(cloneN2Data(current));
    },
    [n2Data],
  );

  const updateTemplate = useCallback(
    (templateId: string, name: string, type: string, inputs: string[], outputs: string[]) => {
      if (!n2Data) return;
      const tmpl = n2Data.templates.find((t) => t.id === templateId);
      if (!tmpl) return;
      tmpl.name = name;
      tmpl.type = type;
      tmpl.inputs = [...inputs];
      tmpl.outputs = [...outputs];
      // Propagate to all linked elements
      const allElems = findAllElements(n2Data.disciplines);
      for (const el of allElems) {
        if (el.templateId === templateId) {
          el.type = type;
          [...el.inputs].forEach((v) => el.removeInput(v));
          inputs.forEach((v) => el.addInput(v));
          [...el.outputs].forEach((v) => el.removeOutput(v));
          outputs.forEach((v) => el.addOutput(v));
        }
      }
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const removeTemplate = useCallback(
    (templateId: string) => {
      if (!n2Data) return;
      // Unlink all elements that reference this template
      const allElems = findAllElements(n2Data.disciplines);
      for (const el of allElems) {
        if (el.templateId === templateId) {
          el.templateId = undefined;
        }
      }
      n2Data.templates = n2Data.templates.filter((t) => t.id !== templateId);
      setN2Data(cloneN2Data(n2Data));
    },
    [n2Data],
  );

  const unlinkElement = useCallback(
    (elementId: string) => {
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const el = allElems.find((e) => e.id === elementId);
      if (el) {
        el.templateId = undefined;
        setN2Data(cloneN2Data(n2Data));
      }
    },
    [n2Data],
  );

  return (
    <DiagramContext.Provider value={{ n2Data, setN2Data, addElement, removeElement, updateElement, addConnection, addConnectionAutoVars, removeConnection, updateConnection, addProcess, removeProcess, updateProcess, addTemplate, updateTemplate, removeTemplate, unlinkElement }}>
      {children}
    </DiagramContext.Provider>
  );
}

export function useDiagram(): DiagramContextValue {
  const ctx = useContext(DiagramContext);
  if (!ctx) {
    throw new Error("useDiagram must be used within a DiagramProvider");
  }
  return ctx;
}
