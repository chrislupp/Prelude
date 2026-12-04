// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SelectField from "./SelectField";

describe("SelectField", () => {
  it("is still a native select: its props, its ref, and its options reach the control", async () => {
    const onChange = vi.fn();
    const ref = createRef<HTMLSelectElement>();
    render(
      <SelectField ref={ref} aria-label="Unit" value="in" onChange={onChange} className="rounded-md" data-testid="unit">
        <option value="in">in</option>
        <option value="mm">mm</option>
      </SelectField>,
    );

    const select = screen.getByRole("combobox", { name: "Unit" });
    expect(select).toBe(ref.current);
    expect(select).toHaveClass("rounded-md");
    expect(select).toHaveAttribute("data-testid", "unit");

    await userEvent.selectOptions(select, "mm");
    expect(onChange).toHaveBeenCalledOnce();
  });

  // The wrapper is what sits in the row, so width, margin, and flex go on it;
  // the select fills it. The chevron is ours and says nothing to a screen reader.
  it("puts the layout on the wrapper and draws a decorative chevron beside the control", () => {
    render(
      <SelectField wrapperClassName="mb-3" compact aria-label="Kind">
        <option>Driver</option>
      </SelectField>,
    );

    const wrapper = screen.getByRole("combobox").parentElement!;
    expect(wrapper).toHaveClass("select-field", "select-field-compact", "mb-3");
    const chevron = wrapper.querySelector("svg")!;
    expect(chevron).toHaveAttribute("aria-hidden", "true");
    expect(chevron.previousElementSibling).toBe(screen.getByRole("combobox"));
  });
});
