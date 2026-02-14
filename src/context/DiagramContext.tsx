import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import type { N2Data } from "mdo-n2";

interface DiagramContextValue {
  n2Data: N2Data | null;
  setN2Data: (data: N2Data | null) => void;
}

const DiagramContext = createContext<DiagramContextValue | null>(null);

export function DiagramProvider({ children }: { children: ReactNode }) {
  const [n2Data, setN2Data] = useState<N2Data | null>(null);

  return (
    <DiagramContext.Provider value={{ n2Data, setN2Data }}>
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
