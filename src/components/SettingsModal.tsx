import { useEffect } from "react";
import { useTheme } from "../context/ThemeContext";
import type { Theme } from "../context/ThemeContext";

interface SettingsModalProps {
  onClose: () => void;
}

const THEMES: { value: Theme; label: string; description: string }[] = [
  { value: "dark", label: "Dark", description: "Graphite shell and dark canvas" },
  { value: "light", label: "Light", description: "Bright shell and white canvas" },
];

export default function SettingsModal({ onClose }: SettingsModalProps) {
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      data-testid="settings-backdrop"
    >
      <div
        className="w-96 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
        data-testid="settings-modal"
      >
        <h2 className="mb-4 text-lg font-semibold text-chrome-100">Settings</h2>

        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">Appearance</p>
        <div className="flex gap-3">
          {THEMES.map((t) => (
            <button
              key={t.value}
              onClick={() => setTheme(t.value)}
              data-testid={`theme-${t.value}-btn`}
              aria-pressed={theme === t.value}
              className={`flex flex-1 flex-col gap-2 rounded-lg border p-3 text-left transition ${
                theme === t.value
                  ? "border-accent-500 bg-accent-500/10"
                  : "border-chrome-700 hover:border-chrome-600 hover:bg-chrome-800"
              }`}
            >
              <span
                className={`h-10 w-full rounded-md border ${
                  t.value === "dark" ? "border-[#252d39] bg-[#11151d]" : "border-[#d2d9e2] bg-[#ffffff]"
                }`}
                aria-hidden
              >
                <span
                  className={`mt-2 ml-2 block h-1.5 w-1/2 rounded-full ${
                    t.value === "dark" ? "bg-[#333d4d]" : "bg-[#d2d9e2]"
                  }`}
                />
                <span className="mt-1 ml-2 block h-1.5 w-1/3 rounded-full bg-accent-500/70" />
              </span>
              <span className="text-sm font-medium text-chrome-100">{t.label}</span>
              <span className="text-xs text-chrome-400">{t.description}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-chrome-400">Your choice is saved as the default for future launches.</p>

        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-md bg-chrome-800 px-4 py-2 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100"
            data-testid="settings-close-btn"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
