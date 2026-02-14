import { useNavigate } from "react-router-dom";

export default function Home() {
  const navigate = useNavigate();

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
      <div className="flex flex-col items-center gap-8">
        <h1 className="text-4xl font-bold text-gray-800">Catinaccio</h1>
        <p className="text-gray-500">N2 Diagram Editor</p>
        <div className="flex gap-4">
          <button
            onClick={() => navigate("/diagram")}
            className="rounded-lg bg-blue-600 px-8 py-3 text-lg font-medium text-white shadow-md transition hover:bg-blue-700 hover:shadow-lg"
          >
            New
          </button>
          <button
            onClick={() => navigate("/diagram")}
            className="rounded-lg border-2 border-blue-600 bg-white px-8 py-3 text-lg font-medium text-blue-600 shadow-md transition hover:bg-blue-50 hover:shadow-lg"
          >
            Open
          </button>
        </div>
      </div>
    </div>
  );
}
