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

import { useEffect, useState } from "react";
import { useDiagram } from "../context/DiagramContext";
import { useEditorSnapshot } from "../context/EditorContext";
import { useDraftSnapshot, useEditorDrafts } from "../context/EditorDraftContext";
import { useHardwareKeyboard, useTouchPointer } from "../hooks/useInputKind";
import { MIN_READABLE_FONT_PT } from "./ExportControls";
import { addElementStep } from "../tutorials/addElement";
import type { PracticeTask } from "../tutorials";
import type { Problem } from "../utils/diagnostics";

interface PracticeGuideProps {
  task: PracticeTask;
  menuAnchor: { x: number; y: number } | null;
  problems: Problem[];
  activeProblem: Problem | null;
  figure: { format: string; width: number; unit: string; fontPt: number; clipped: boolean; autoFit: boolean };
  onEnd: () => void;
}

const prompt = (title: string, body: string) => ({ title, body, done: false });
const complete = (body: string) => ({ title: "Tutorial complete", body, done: true });

/** After Try it, follow the live editor without taking focus or intercepting its shortcuts. */
export default function PracticeGuide({ task, menuAnchor, problems, activeProblem, figure, onEnd }: PracticeGuideProps) {
  const { n2Data, canRedo } = useDiagram();
  const editor = useEditorSnapshot();
  const touch = useTouchPointer();
  const keyboard = useHardwareKeyboard();
  const drafts = useEditorDrafts();
  const element = useDraftSnapshot(drafts.element);
  const connection = useDraftSnapshot(drafts.connection);
  const aero = n2Data?.findElement("aero");

  // The wing looks the same at the start and after Undo. Only a committed
  // name change counts, even if the learner uses a name of their own.
  const renamed = !!aero && aero.name !== "Aerodynamics";
  const [sawRename, setSawRename] = useState(false);
  useEffect(() => {
    if (task === "edit" && renamed) setSawRename(true);
  }, [task, renamed]);

  const [sizedColumn, setSizedColumn] = useState(false);
  useEffect(() => {
    if (task === "export" && figure.unit === "in" && figure.width === 4) setSizedColumn(true);
  }, [task, figure.unit, figure.width]);

  function currentStep() {
    switch (task) {
      case "add":
        if (editor.mode !== "select") return prompt("Add an element", "Choose Edit to see where you can add elements.");
        return { ...addElementStep(element, !!menuAnchor, touch, keyboard), done: false };

      case "edit":
        if (renamed) return prompt("Undo the rename", "Choose Undo beside the diagram name to restore Aerodynamics.");
        if (sawRename && canRedo && aero) return complete("Undo restored Aerodynamics. Redo brings your edit back.");
        if (!element.open || element.elementId !== "aero") {
          if (editor.mode !== "select") return prompt("Rename a discipline", "Choose Edit to rename Aerodynamics.");
          if (!touch) return prompt("Rename a discipline", "Click Aerodynamics to open it in the inspector.");
          return prompt("Rename a discipline", editor.selection.some(item => item.id === "aero")
            ? "Tap Aerodynamics again to open it in the inspector."
            : "Tap Aerodynamics to select it, then tap it again to open it.");
        }
        return prompt("Rename a discipline", "Change Name to Wing Aerodynamics and choose Save in the inspector.");

      case "connections":
        if (aero?.conn.some(c => c.targetElementId === "struct" && c.outputName === "lift" && c.inputName === "lift")) {
          return complete("Structures now receives lift from Aerodynamics.");
        }
        if (!connection.open || connection.source?.id !== "aero" || connection.target?.id !== "struct") {
          return prompt("Open the connection", "In Edit connections, choose the faint circle above the diagonal.");
        }
        return prompt("Wire the two ports", connection.selected?.side === "out"
          ? "Choose lift under Inputs to connect Structures."
          : "Choose lift under Outputs to send it from Aerodynamics.");

      case "problems":
        if (n2Data?.disciplines.some(el => el.type === "solver") && !problems.some(p => p.rule === "unsolved-loop")) {
          return complete("The solver now handles the feedback. The loop warning has cleared.");
        }
        if (!editor.problems.open || activeProblem?.rule !== "unsolved-loop") {
          return prompt("Locate the loop", "In Problems, select the warning about Aerodynamics and Structures.");
        }
        return prompt("Add the missing solver", "Choose the wand on the warning to route feedback through a solver.");

      case "processes": {
        if (n2Data?.processes.some(({ steps }) => steps.length === 2 && steps[0] === "aero" && steps[1] === "struct")) {
          return complete("The process runs Aerodynamics first and Structures second.");
        }
        const steps = editor.processDraft.steps;
        if (!steps.length) return prompt("Start the process", "In Edit processes, choose Aerodynamics first.");
        if (steps[0].id !== "aero" || steps.length > 2 || (steps.length === 2 && steps[1].id !== "struct")) {
          return prompt("Check the run order", "Choose Cancel and start again with Aerodynamics, then Structures.");
        }
        if (steps.length === 1) return prompt("Add the second step", "Choose Structures next. It uses lift from Aerodynamics.");
        return prompt("Save the run order", "Check the two numbered steps and choose Add process.");
      }

      case "export":
        if (editor.mode !== "export" || figure.format !== "pdf") return prompt("Choose a format", "In Export, select PDF.");
        if (figure.unit !== "in" || !sizedColumn) {
          return prompt("Size the page", "Set the unit to inches (in) and the width to 4.");
        }
        if (figure.clipped) return prompt("Fit the wing", "Choose Fit to page to bring the whole diagram into view.");
        if (!figure.autoFit) return prompt("Check the font size", "Review the text size, then select Auto-fit on page resize.");
        if (figure.fontPt < MIN_READABLE_FONT_PT) {
          return prompt("Make the labels readable", figure.width === 4
            ? "The wing fits, but the labels are small. Increase the width to 5 inches and watch the font size change."
            : "Enlarge the page until the font reaches at least 8 pt. Increase the height if a wider page makes no difference.");
        }
        return complete("The wing fits. Check the labels at print size before publishing.");
    }
  }

  const step = currentStep();
  // Keep clear of the left-hand Problems panel, right-hand inspectors,
  // upper connection cell and the process draft bar at the bottom.
  const onRight = task === "problems" || task === "processes" ||
    (task === "add" && !element.open && (!menuAnchor || menuAnchor.x < window.innerWidth / 2)) ||
    (task === "edit" && !element.open);
  const position = task === "connections" ? "safe-b safe-l bottom-24 left-24"
    : onRight ? "safe-t safe-r top-20 right-4"
    : "safe-t safe-l top-20 left-24";

  // The last insertion point sits below the center of the practice wing.
  // Keep the guide above it even with secondary instructions expanded.
  const adding = task === "add" && !element.open && !menuAnchor;
  const size = task === "add"
    ? "w-[22rem] max-w-[clamp(12rem,100%-28rem,22rem)]"
    : "w-[304px] max-w-[clamp(12rem,100%-28rem,19rem)]";

  const height = adding
    ? "max-h-[calc(50%_-_1rem_-_var(--safe-top))]"
    : "max-h-[calc(100%-7rem-var(--safe-top)-var(--safe-bottom)-var(--keyboard-inset,0px))]";

  return (
    <section
      aria-label="Tutorial"
      className={`touch-roomy absolute ${position} ${size} ${height} flex flex-col items-start rounded-xl bg-chrome-900 px-4 py-3 shadow-float`}>
      <div role="status" aria-atomic="true" className="min-h-0 overflow-y-auto">
        <h2 className="title-display text-sm text-chrome-100">{step.title}</h2>
        <div className="mt-1 space-y-2 text-sm text-chrome-300 [&_strong]:font-semibold [&_strong]:text-chrome-100 [&_code]:font-mono [&_code]:text-xs">{step.body}</div>
      </div>
      <button
        title={step.done ? "Finish the tutorial and keep editing" : "End the tutorial and keep editing"}
        onClick={onEnd}
        className="mt-2 shrink-0 rounded-md px-2 py-1 text-sm font-medium text-accent-400 hover:bg-chrome-800"
      >
        {step.done ? "Done" : "End Tour"}
      </button>
    </section>
  );
}
