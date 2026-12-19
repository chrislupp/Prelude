// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
