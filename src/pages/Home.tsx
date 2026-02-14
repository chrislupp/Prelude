import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { validateInput, convert } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { useDiagram } from "../context/DiagramContext";

export default function Home() {
  const navigate = useNavigate();
  const { setN2Data } = useDiagram();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleNew = () => {
    setN2Data(null);
    navigate("/diagram");
  };

  const handleOpen = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const json = JSON.parse(reader.result as string);

        const validation = validateInput(json);
        if (!validation.valid) {
          alert(`Invalid file:\n${validation.errors.join("\n")}`);
          return;
        }

        const { data, warnings } = convert(json as N2Input);
        if (warnings.length > 0) {
          console.warn("Conversion warnings:", warnings);
        }

        setN2Data(data);
        navigate("/diagram");
      } catch (err) {
        alert(`Failed to load file: ${(err as Error).message}`);
      }
    };
    reader.onerror = () => {
      alert("Failed to read file");
    };
    reader.readAsText(file);

    // Reset so the same file can be re-selected
    e.target.value = "";
  };

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-8">
        <h1 className="text-4xl font-bold text-gray-800">Catinaccio</h1>
        <p className="text-gray-500">N2 Diagram Editor</p>
        <div className="flex gap-4">
          <button
            onClick={handleNew}
            className="rounded-lg bg-blue-600 px-8 py-3 text-lg font-medium text-white shadow-md transition hover:bg-blue-700 hover:shadow-lg"
          >
            New
          </button>
          <button
            onClick={handleOpen}
            className="rounded-lg border-2 border-blue-600 bg-white px-8 py-3 text-lg font-medium text-blue-600 shadow-md transition hover:bg-blue-50 hover:shadow-lg"
          >
            Open
          </button>
          <button
            disabled
            className="rounded-lg border-2 border-gray-300 bg-white px-8 py-3 text-lg font-medium text-gray-400 shadow-md cursor-not-allowed"
          >
            Load from Database
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleFileChange}
          data-testid="file-input"
        />
      </div>
    </div>
  );
}
