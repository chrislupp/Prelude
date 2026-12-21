/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { useLayoutEffect, useRef, useState } from "react";
import OpenMDAOHelp from "./OpenMDAOHelp";
import changelog from "../../CHANGELOG.md?raw";
import { version } from "../../package.json";
import { APP_MENU, commandShortcut, FEEDBACK_URL } from "../utils/appMenu";
import { formatActionShortcut, formatKey, formatShiftKey } from "../utils/shortcuts";

const titles = { openmdao: "OpenMDAO Export", shortcuts: "Keyboard Shortcuts", "release-notes": "Release Notes", feedback: "Give Feedback" };
const groups = { file: "File", mode: "Editor", arrange: "Selection", view: "View", app: "Application" };

// Release builds already carry the new version, but the changelog only
// gets dated after the installers have been verified.
const notes = changelog.split(/^## /m).slice(1).find(section => /^- /m.test(section))
  ?.replace(/^.*?\n/, `Prelude ${version}\n`).split("### Documentation & Infrastructure")[0];

function Feedback() {
  const address = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_URL);
      setStatus("Link copied.");
    } catch {
      address.current?.select();
      setStatus("Link selected. Press " + formatActionShortcut("c") + " to copy.");
    }
  };
  return (
    <div className="space-y-3">
      <p>Report an issue or suggest a feature on GitHub.</p>
      <div className="flex items-center gap-2">
        <input ref={address} aria-label="GitHub Issues address" readOnly value={FEEDBACK_URL}
          onFocus={event => event.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1.5" />
        <button title="Copy the GitHub Issues link" onClick={copy}
          className="rounded-md bg-accent-solid px-3 py-1.5 font-medium text-accent-ink hover:bg-accent-solid-hover">Copy link</button>
      </div>
      <p role="status" className="text-accent-400 empty:hidden">{status}</p>
      <p className="select-text">Include Prelude {version}, your operating system, what you tried, what you expected and what happened.</p>
      <p>Reports are public. Remove sensitive data from diagrams and screenshots before sharing them.</p>
    </div>
  );
}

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
        {topic === "openmdao" && <OpenMDAOHelp />}
        {topic === "shortcuts" && <Shortcuts />}
        {topic === "release-notes" && notes?.trim().split("\n").map((line, i) => {
          if (!line) return null;
          const plain = line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[`*]/g, "");
          return line.startsWith("- ")
            ? <p key={i} className="mb-3 leading-relaxed">{plain.slice(2)}</p>
            : <h3 key={i} className="mb-3 font-semibold text-chrome-100">{plain.replace(/^### /, "")}</h3>;
        })}
        {topic === "feedback" && <Feedback />}
      </div>
    </dialog>
  );
}
