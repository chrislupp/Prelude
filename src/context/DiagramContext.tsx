import { createContext, useContext, useState, useCallback } from "react";
import type { ReactNode } from "react";
import { N2Data, N2Element } from "mdo-n2";

function cloneN2Data(original: N2Data): N2Data {
  return Object.assign(new N2Data(), original);
}

interface DiagramContextValue {
  n2Data: N2Data | null;
  setN2Data: (data: N2Data | null) => void;
  addElement: (name: string, id: string, type: string) => void;
}

const DiagramContext = createContext<DiagramContextValue | null>(null);

export function DiagramProvider({ children }: { children: ReactNode }) {
  const [n2Data, setN2Data] = useState<N2Data | null>(null);

  const addElement = useCallback(
    (name: string, id: string, type: string) => {
      const current = n2Data ?? new N2Data();
      current.disciplines.push(new N2Element(name, id, type));
      setN2Data(cloneN2Data(current));
    },
    [n2Data],
  );

  return (
    <DiagramContext.Provider value={{ n2Data, setN2Data, addElement }}>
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
