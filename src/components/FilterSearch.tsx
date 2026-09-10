// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

interface FilterSearchProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name, e.g. "Filter types by name". */
  label: string;
  testId: string;
}

/**
 * The name filter that heads a library column. Escape clears it rather than
 * reaching the page, where it would close the screen the user is filtering.
 */
export default function FilterSearch({ value, onChange, label, testId }: FilterSearchProps) {
  return (
    <div className="relative h-7 shrink-0">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        aria-hidden="true"
        className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-chrome-400"
      >
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder="Filter"
        aria-label={label}
        data-testid={testId}
        className="h-7 w-36 rounded-md border border-chrome-700 bg-chrome-950 pl-7 pr-2 text-xs text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
      />
    </div>
  );
}
