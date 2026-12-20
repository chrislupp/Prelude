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

import ModalSurface from "./ModalSurface";
import { Required, FormSummary, useFormFeedback } from "./FormFeedback";
import { useEffect, useRef } from "react";
import type { ProcessDraftController, ProcessDraftCommand } from "../application/processDraft";
import { useDraftSnapshot } from "../context/EditorDraftContext";
import { useNativeEditorForm } from "../hooks/useNativeEditorForms";
import { formatKey } from "../utils/shortcuts";
import SelectField from "./SelectField";

/** What a page records about the process it opened: which one, and what it held. */
export interface ProcessValues {
  index: number;
  steps: string[];
  arrow: boolean;
}

interface ProcessModalProps {
  /**
   * The process draft this dialog presents. The same controller drives the
   * native process form on a phone, so both edit through one authority; while
   * the native one is showing, this renders nothing.
   */
  controller: ProcessDraftController;
  onClose: () => void;
}

export default function ProcessModal({ controller, onClose }: ProcessModalProps) {
  const state = useDraftSnapshot(controller);
  const nativeActive = useNativeEditorForm("process", state, onClose);
  const { open, steps, arrow, choices, canCommit: canSubmit } = state;
  const feedback = useFormFeedback(state.draftId, Object.fromEntries(state.rows.map(({ issue }, i) => [
    `process-step-${i}`, !issue ? undefined : (issue === "adjacent-repeat" ? "Choose a different element from the preceding step." : `Choose an available element for step ${i + 1}.`),
  ])));
  const firstSelectRef = useRef<HTMLSelectElement>(null);
  const send = (command: ProcessDraftCommand) => controller.dispatch(controller.intent(command));
  const close = () => { send({ kind: "cancel" }); onClose(); };
  useEffect(() => {
    if (open && !nativeActive) firstSelectRef.current?.focus();
  }, [open, nativeActive, state.draftId]);
  const handleStepChange = (occurrence: number, elementId: string) => {
    send({ kind: "setStep", occurrence, elementId });
    // Changing a step can also invalidate its successor.
    feedback.touch(`process-step-${occurrence}`);
    if (steps[occurrence + 1]) feedback.touch(`process-step-${occurrence + 1}`);
  };
  const focusStep = (index: number) => requestAnimationFrame(() => {
    (document.getElementById(`process-step-${index}`) ?? document.getElementById("process-add-step"))?.focus();
  });
  const expandStep = (occurrence: number) => {
    const result = send({ kind: "expandStep", occurrence });
    focusStep(Math.min(occurrence, result.state.steps.length - 1));
  };
  const handleAddStep = () => {
    send({ kind: "addStep" });
    focusStep(steps.length);
  };
  const handleRemoveStep = (occurrence: number) => {
    send({ kind: "removeStep", occurrence });
    focusStep(Math.min(occurrence, steps.length - 2));
  };
  const handleSubmit = () => { if (feedback.validate() && canSubmit && send({ kind: "commit" }).status === "applied") onClose(); };
  const handleDelete = () => { if (send({ kind: "delete" }).status === "applied") onClose(); };
  if (!open || nativeActive) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={close}
      data-testid="process-modal-backdrop"
    >
      <ModalSurface
        onDismiss={close}
        // modal-fit holds it inside a screen shorter or narrower than the dialog
        // (a phone), clear of the toolbar's strip; it changes nothing where the
        // dialog already fits.
        aria-label="Edit Process"
        className="modal-fit w-96 rounded-xl bg-chrome-900 p-6 shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 title-display text-lg text-chrome-100">Edit Process</h2>

        <p className="mb-2 block text-sm font-medium text-chrome-300">Steps<Required /></p>
        <div className="mb-3 space-y-2" data-testid="steps-list">
          {steps.map((step, i) => {
            const container = state.rows[i].container;
            const missing = state.rows[i].issue === "missing";
            const detailId = container || missing ? `step-detail-${i}` : undefined;
            const members = container?.memberCount ?? 0;
            return (
              <div key={i}>
                <div className="flex items-center gap-2">
                  <span className="w-5 text-right font-mono text-xs text-chrome-400">{i + 1}.</span>
                  <SelectField
                    wrapperClassName="flex-1"
                    ref={i === 0 ? firstSelectRef : undefined}
                    aria-label={`Step ${i + 1}`}
                    required {...feedback.field(`process-step-${i}`)}
                    {...(detailId && { "aria-invalid": true, "aria-describedby": detailId })}
                    value={step}
                    onChange={(e) => handleStepChange(i, e.target.value)}
                    className={`rounded-md border bg-chrome-950 px-3 py-1.5 text-sm text-chrome-100 focus:outline-none focus:ring-1 ${
                      container || missing ? "border-error-500/70 focus:border-error-500 focus:ring-error-500" : "border-chrome-500 focus:border-accent-500 focus:ring-accent-500"
                    }`}
                    data-testid={`step-select-${i}`}
                  >
                    <option value="">Select element...</option>
                    {container && (
                      <option value={container.id} disabled>
                        {container.name} ({container.type})
                      </option>
                    )}
                    {missing && (
                      <option value={step} disabled>
                        {step} (missing)
                      </option>
                    )}
                    {choices.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </SelectField>
                  <button
                    onClick={() => handleRemoveStep(i)}
                    disabled={steps.length <= 2}
                    title={steps.length <= 2 ? "A process needs at least two steps" : `Remove step ${i + 1} from the process`}
                    className="rounded p-1 text-chrome-400 hover:bg-chrome-800 hover:text-chrome-200 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    data-testid={`remove-step-${i}`}
                    aria-label={`Remove step ${i + 1}`}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                      <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                    </svg>
                  </button>
                </div>
                {!detailId && feedback.error(`process-step-${i}`)}
                {container && (
                  <p id={detailId} className="ml-7 mt-1 text-xs text-error-400" data-testid={`step-container-${i}`}>
                    A process goes to the elements in a {container.type}, not to the {container.type} itself.{" "}
                    <button
                      onClick={() => expandStep(i)}
                      title={members === 0 ? `Remove this ${container.type} from the process` : `Replace this ${container.type} with its elements`}
                      className="font-medium text-accent-400 hover:text-accent-300"
                      data-testid={`expand-step-${i}`}
                    >
                      {members === 0 ? "Remove it" : `Expand into its ${members} ${members === 1 ? "element" : "elements"}`}
                    </button>
                  </p>
                )}
                {missing && (
                  <p id={detailId} className="ml-7 mt-1 text-xs text-error-400" data-testid={`step-missing-${i}`}>
                    No element has the id <span className="font-mono">{step}</span>. Choose an available element{steps.length > 2 ? " or remove the step" : ""}.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <button
          onClick={handleAddStep}
          title="Add another step to the process"
          className="mb-4 text-sm text-accent-400 hover:text-accent-300"
          id="process-add-step" data-testid="add-step-btn"
        >
          + Add Step
        </button>

        <label className="mb-4 flex items-center gap-2 text-sm text-chrome-300">
          <input
            type="checkbox"
            checked={arrow}
            onChange={(e) => send({ kind: "setArrow", value: e.target.checked })}
            className="rounded accent-accent-solid"
            data-testid="arrow-checkbox"
          />
          Show arrowheads
        </label>

        <FormSummary message={feedback.summary || (steps.length < 2 ? state.fieldErrors.steps : undefined)} />
        {state.fieldErrors.document && (
          <p role="alert" className="mb-3 text-sm text-error-400" data-testid="process-stale">
            {state.fieldErrors.document}
          </p>
        )}
        <div className="flex justify-between">
          <button
            onClick={handleDelete}
            title="Delete this process from the diagram"
            className="rounded-md bg-error-500/15 px-4 py-2 text-sm font-medium text-error-400 hover:bg-error-500/25"
            data-testid="delete-process-btn"
          >
            Delete
          </button>
          <div className="flex gap-2">
            <button
              onClick={close}
              title={`Close without saving (${formatKey("escape")})`}
              className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!!state.fieldErrors.document}
              title={state.fieldErrors.document || feedback.summary || `Save the changes to this process (${formatKey("enter")})`}
              className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </ModalSurface>
    </div>
  );
}
