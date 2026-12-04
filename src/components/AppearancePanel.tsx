// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import darkAppIcon from "../assets/app-icon-dark.svg";
import lightAppIcon from "../assets/app-icon-light.svg";
import { useSettingsController, useSettingsSnapshot } from "../context/SettingsContext";
import { useTheme } from "../context/ThemeContext";
import type { AppearanceMode } from "../context/ThemeContext";
import type { Palette, PaletteTokens } from "../theme/palette";
import type { AppIcon } from "../utils/desktop";

const MODES: { value: AppearanceMode; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const APP_ICONS: { value: AppIcon; label: string; src: string }[] = [
  { value: "light", label: "Light", src: lightAppIcon },
  { value: "dark", label: "Dark", src: darkAppIcon },
];

/** What the choice reaches, which depends on how far the host lets it go. */
const APP_ICON_NOTES = {
  running: "Shown in the Dock or taskbar while Prelude is open. Once it quits, the installed light icon returns.",
  installed: "Used wherever the system shows Prelude's icon, and kept after it quits.",
} as const;

/**
 * A palette's own colors, laid out the way the app lays them out: page,
 * panel, text, accent. Everything is an inline style because these swatches
 * have to show a palette that is not the active one — the utility classes all
 * resolve to whatever is currently applied to `<html>`.
 */
function PalettePreview({ tokens, className = "" }: { tokens: PaletteTokens; className?: string }) {
  return (
    <span
      className={`flex items-center gap-1.5 overflow-hidden rounded-md border p-2 ${className}`}
      style={{ background: tokens.chrome[950], borderColor: tokens.chrome[700] }}
      aria-hidden
    >
      <span
        className="h-8 w-7 shrink-0 rounded-sm border"
        style={{ background: tokens.chrome[900], borderColor: tokens.chrome[700] }}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="block h-1.5 w-full rounded-full" style={{ background: tokens.chrome[200] }} />
        <span className="block h-1.5 w-3/5 rounded-full" style={{ background: tokens.chrome[600] }} />
        <span className="block h-1.5 w-2/5 rounded-full" style={{ background: tokens.accent[500] }} />
      </span>
    </span>
  );
}

/** System follows the OS, so it previews both halves rather than picking one. */
function ModePreview({ palette, mode }: { palette: Palette; mode: AppearanceMode }) {
  if (mode !== "system") return <PalettePreview tokens={palette.modes[mode]} />;
  return (
    <span className="flex overflow-hidden rounded-md" aria-hidden>
      <PalettePreview tokens={palette.modes.light} className="w-1/2 rounded-r-none border-r-0" />
      <PalettePreview tokens={palette.modes.dark} className="w-1/2 rounded-l-none" />
    </span>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="mb-3 label-section text-chrome-400">{children}</p>
  );
}

/** The card chrome shared by the mode buttons and the palette cards. */
function choiceClasses(selected: boolean): string {
  return `flex flex-col gap-2.5 rounded-lg border p-3 text-left transition ${
    selected
      ? "border-accent-500 bg-accent-500/10"
      : "border-chrome-700 hover:border-chrome-600 hover:bg-chrome-800"
  }`;
}

/**
 * The light or dark tile. The host keeps the choice rather than localStorage,
 * because it needs it before any renderer exists — to draw the first window's
 * icon, or because the system itself applies it.
 */
function AppIconSection() {
  const controller = useSettingsController();
  const { icon: state } = useSettingsSnapshot().appearance;
  const { capability: scope, current: icon } = state;
  if (scope === "none") return null;
  const choose = (icon: AppIcon) => controller.dispatch({ kind: "set-icon", icon });

  return (
    <div>
      <SectionLabel>App Icon</SectionLabel>
      <div className="grid grid-cols-3 gap-5">
        {APP_ICONS.map((option) => (
          <button
            key={option.value}
            onClick={() => void choose(option.value)}
            data-testid={`app-icon-${option.value}-btn`}
            aria-pressed={icon === option.value}
            title={`Use the ${option.label.toLowerCase()} app icon`}
            className={choiceClasses(icon === option.value)}
          >
            <img src={option.src} alt="" draggable={false} className="h-16 w-16" />
            <span className="text-sm font-medium text-chrome-100">{option.label}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-2xl text-xs text-chrome-400" data-testid="app-icon-note">
        {APP_ICON_NOTES[scope]}
      </p>
    </div>
  );
}

export default function AppearancePanel() {
  const controller = useSettingsController();
  // What is chosen comes from the settings service, which the native Settings
  // screen reads too. The palettes drawn come from the theme itself: a snapshot
  // carries the tones a native screen needs, not a palette's description.
  const { palettes } = useTheme();
  const { resolved: theme, mode: appearanceMode, paletteId } = useSettingsSnapshot().appearance;
  const palette = palettes.find((p) => p.id === paletteId) ?? palettes[0];
  const setAppearanceMode = (mode: AppearanceMode) => { void controller.dispatch({ kind: "set-appearance", mode }); };
  const setPaletteId = (paletteId: string) => { void controller.dispatch({ kind: "set-palette", paletteId }); };

  return (
    <div className="flex flex-col gap-12">
      <div>
        <SectionLabel>Mode</SectionLabel>
        <div className="grid grid-cols-3 gap-5">
          {MODES.map((mode) => (
            <button
              key={mode.value}
              onClick={() => setAppearanceMode(mode.value)}
              data-testid={`theme-${mode.value}-btn`}
              aria-pressed={appearanceMode === mode.value}
              title={
                mode.value === "system"
                  ? "Follow the system's light or dark setting"
                  : `Use the ${mode.label.toLowerCase()} appearance`
              }
              className={choiceClasses(appearanceMode === mode.value)}
            >
              <ModePreview palette={palette} mode={mode.value} />
              <span className="text-sm font-medium text-chrome-100">{mode.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <SectionLabel>Theme</SectionLabel>
        <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
          {palettes.map((option) => (
            <button
              key={option.id}
              onClick={() => setPaletteId(option.id)}
              data-testid={`palette-${option.id}-btn`}
              aria-pressed={palette.id === option.id}
              title={`Use the ${option.label} theme`}
              className={choiceClasses(palette.id === option.id)}
            >
              <PalettePreview tokens={option.modes[theme]} />
              <span className="text-sm font-medium text-chrome-100">{option.label}</span>
              <span className={`text-xs ${palette.id === option.id ? "text-chrome-300" : "text-chrome-400"}`}>{option.description}</span>
            </button>
          ))}
        </div>
      </div>

      <AppIconSection />

      <p className="max-w-2xl text-xs text-chrome-400">
        Your choice is saved as the default for future launches. Themes cover the app and the
        editor&rsquo;s on-canvas controls; the colors of the elements themselves live under Diagram
        Style.
      </p>
    </div>
  );
}
