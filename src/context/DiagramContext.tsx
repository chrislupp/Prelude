import { createContext, useContext, useState, useCallback } from "react";
import type { ReactNode } from "react";
import { N2Data, N2Element } from "mdo-n2";

function cloneN2Data(original: N2Data): N2Data {
  return Object.assign(new N2Data(), original);
}

interface DiagramContextValue {
  n2Data: N2Data | null;
  setN2Data: (data: N2Data | null) => void;
  addElement: (name: string, id: string, type: string, index?: number, inputs?: string[], outputs?: string[]) => void;
  removeElement: (index: number) => void;
  updateElement: (index: number, name: string, id: string, type: string, inputs?: string[], outputs?: string[]) => void;
}

const DiagramContext = createContext<DiagramContextValue | null>(null);

export function DiagramProvider({ children }: { children: ReactNode }) {
  const [n2Data, setN2Data] = useState<N2Data | null>(null);

  const addElement = useCallback(
    (name: string, id: string, type: string, index?: number, inputs?: string[], outputs?: string[]) => {
      const current = n2Data ?? new N2Data();
      const elem = new N2Element(name, id, type);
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

  return (
    <DiagramContext.Provider value={{ n2Data, setN2Data, addElement, removeElement, updateElement }}>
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
