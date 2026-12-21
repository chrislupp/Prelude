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

import { useState } from "react";

type Errors = Record<string, string | undefined>;

/** Keys are control IDs in reading order. The draft remains the source of validity. */
export function useFormFeedback(session: unknown, errors: Errors) {
  const [seen, setSeen] = useState<{ session: unknown; fields: string[]; submitted: boolean }>({
    session, fields: [], submitted: false,
  });
  if (seen.session !== session) setSeen({ session, fields: [], submitted: false });

  const touch = (id: string) => setSeen(prev => prev.fields.includes(id) ? prev : { ...prev, fields: [...prev.fields, id] });
  const message = (id: string) => seen.submitted || seen.fields.includes(id) ? errors[id] : undefined;
  const field = (id: string, hint?: string) => ({
    id,
    onBlur: () => touch(id),
    "aria-invalid": message(id) ? true : undefined,
    "aria-describedby": [hint, message(id) && id + "-error"].filter(Boolean).join(" ") || undefined,
  });
  const error = (id: string, testId?: string) => message(id) && (
    <p id={id + "-error"} data-testid={testId} className="my-1 break-words text-xs text-error-400">{message(id)}</p>
  );
  const validate = () => {
    const first = Object.keys(errors).find(id => errors[id]);
    if (!first) return true;
    setSeen(prev => ({ ...prev, submitted: true }));
    const control = document.getElementById(first);
    control?.focus();
    control?.scrollIntoView?.({ block: "center" });
    return false;
  };
  const visible = Object.keys(errors).filter(id => message(id));
  const summary = visible.length ? (visible.length > 1 ? `Check ${visible.length} fields. ` : "") + message(visible[0]) : "";
  return { field, error, message, touch, validate, summary };
}

export function FormSummary({ message }: { message?: string }) {
  return (
    <p role="status" aria-atomic="true" className={message ? "max-h-16 min-w-0 basis-full overflow-y-auto break-words text-xs text-error-400" : "sr-only"}>
      {message}
    </p>
  );
}

export function Required() {
  return <span aria-hidden="true" className="ml-1 font-normal normal-case tracking-normal text-chrome-300 after:content-['(required)']" />;
}
