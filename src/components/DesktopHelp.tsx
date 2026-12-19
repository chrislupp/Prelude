// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useLayoutEffect, useRef } from "react";
import changelog from "../../CHANGELOG.md?raw";
import { version } from "../../package.json";
import { APP_MENU, commandShortcut } from "../utils/appMenu";
import { formatActionShortcut, formatKey, formatShiftKey } from "../utils/shortcuts";

const titles = { shortcuts: "Keyboard Shortcuts", "release-notes": "Release Notes", feedback: "Give Feedback" };
const groups = { file: "File", mode: "Editor", arrange: "Selection", view: "View", app: "Application" };

// Release builds already carry the new version, but the changelog only
// gets dated after the installers have been verified.
const notes = changelog.split(/^## /m).slice(1).find(section => /^- /m.test(section))
  ?.replace(/^.*?\n/, `Prelude ${version}\n`).split("### Documentation & Infrastructure")[0];

function Shortcuts() {
  return APP_MENU.map(group => {
    if (group.placement === "help") return null;
    return (
      <section key={group.placement} className="mb-5">
        <h3 className="label-section mb-1 text-chrome-400">{groups[group.placement]}</h3>
        {group.placement === "mode" && (
          <p className="mb-2 text-sm text-chrome-300">
            In Edit, Connections or Processes, Tab to the diagram and use the arrow keys to move.
            Enter opens an element or connection. In Edit, Space toggles selection and {formatShiftKey("F10")} opens element actions.
            In Processes, Space adds a step and Enter saves the sequence.
            In Edit, Tab from the diagram to the + and press Enter. Use Position to insert an element earlier in the diagram.
          </p>
        )}
        {group.placement === "mode" && ["Undo", "Redo"].map((label, index) => (
          <div key={label} className="flex justify-between border-b border-chrome-700 py-1.5">
            {label}<kbd className="font-sans font-medium text-chrome-100">{formatActionShortcut("z", { shift: index === 1 })}</kbd>
          </div>
        ))}
        {group.sections.flat().map(entry => {
          if (!("key" in entry)) return null;
          const shortcut = ["zoom-in", "zoom-out", "zoom-reset"].includes(entry.id)
            ? formatShiftKey(entry.key === "=" ? "plus" : entry.key === "-" ? "minus" : "0")
            : commandShortcut(entry.id);
          return (
            <div className="flex items-baseline justify-between gap-4 border-b border-chrome-700 py-1.5" key={entry.id}>
              <span>{entry.title}{entry.routes.length === 1 && entry.routes[0] === "home" && " (Home)"}</span>
              <kbd className="font-sans font-medium text-chrome-100">{shortcut}</kbd>
            </div>
          );
        })}
      </section>
    );
  });
}

export default function DesktopHelp({ topic, onClose }: { topic: keyof typeof titles; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useLayoutEffect(() => { ref.current!.scrollTop = 0; }, [topic]);
  return (
    <dialog ref={ref} aria-labelledby="help-heading" onCancel={onClose} onKeyDown={e => e.stopPropagation()}
      className="m-auto max-h-[80vh] w-[34rem] rounded-xl bg-chrome-900 text-sm text-chrome-200 shadow-float backdrop:bg-black/40">
      <div className="sticky top-0 flex items-center justify-between border-b border-chrome-700 bg-chrome-900 px-5 py-3">
        <h2 id="help-heading" className="title-display text-lg text-chrome-100">{titles[topic]}</h2>
        <button onClick={onClose} title={`Close Help (${formatKey("escape")})`}
          className="rounded-md px-3 py-1.5 font-medium text-accent-400 hover:bg-chrome-800">Done</button>
      </div>
      <div className="p-5">
        {topic === "shortcuts" && <Shortcuts />}
        {topic === "release-notes" && notes?.trim().split("\n").map((line, i) => {
          if (!line) return null;
          const plain = line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[`*]/g, "");
          return line.startsWith("- ")
            ? <p key={i} className="mb-3 leading-relaxed">{plain.slice(2)}</p>
            : <h3 key={i} className="mb-3 font-semibold text-chrome-100">{plain.replace(/^### /, "")}</h3>;
        })}
        {topic === "feedback" && (
          <div className="space-y-3">
            <p>Send feedback to the person who invited you to try Prelude. Include your operating system and Prelude version {version}.</p>
            <p>Describe what you tried, what you expected, and what happened. For a diagram issue, include a small example with any sensitive data removed.</p>
          </div>
        )}
      </div>
    </dialog>
  );
}
