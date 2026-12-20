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
import {
  configurationError,
  emptyConfiguration,
  hasRules,
  kinds,
  operators,
  optionField,
  resolveConfiguration,
} from "../utils/configuration";
import type { Choices, Configuration, Definition, Option, Rule, Variable } from "../utils/configuration";
import type { ElementDraftSnapshot } from "../application/elementDraft";
import { inspectorField, inspectorFieldOk } from "./LibraryParts";
import SelectField from "./SelectField";

const control = inspectorField + " " + inspectorFieldOk + " min-w-0";
const row = "space-y-2 border-t border-chrome-700 py-3";
const pair = "grid grid-cols-2 gap-2";
const caption = "block min-w-0 space-y-1 break-words text-xs text-chrome-300";

function Action({ label, run }: { label: string; run: () => void }) {
  return (
    <button
      type="button"
      title={label}
      onClick={run}
      className="rounded-md px-1.5 py-1.5 text-xs font-medium text-accent-400 hover:bg-chrome-800"
    >
      {label}
    </button>
  );
}
function Text({ label, value, set, hint }: { label: string; value?: string; set: (v: string) => void; hint?: string }) {
  return (
    <label className={caption}>
      <span>{label}</span>
      <input
        className={control}
        value={value ?? ""}
        spellCheck={false}
        autoCapitalize="off"
        placeholder={hint}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
function Pick<T extends string>({
  label,
  value,
  set,
  items,
}: {
  label: string;
  value: T;
  set: (v: T) => void;
  items: readonly T[];
}) {
  return (
    <label className={caption}>
      <span>{label}</span>
      <SelectField
        compact
        wrapperClassName="w-full"
        className={control}
        value={value}
        onChange={(e) => set(e.target.value as T)}
      >
        {!items.includes(value) && <option value={value}>{value || "Choose…"}</option>}
        {[...new Set(items)].map((item) => (
          <option key={item} value={item}>
            {item || "Unset"}
          </option>
        ))}
      </SelectField>
    </label>
  );
}
function replace<T>(items: T[], index: number, item?: T) {
  return item === undefined ? items.filter((_, i) => i !== index) : items.map((old, i) => (i === index ? item : old));
}
const comparison = (options: Option[]): Rule => ({
  option: options.find((o) => o.type !== "dict")?.name ?? "",
  op: "=",
  value: "",
});
const group = (options: Option[]): Rule => ({ match: "all", rules: [comparison(options)] });
const choices = (o?: Option) =>
  o?.choices ? o.choices.split(",").map((v) => v.trim()) : o?.type === "bool" ? ["true", "false"] : [];

function Condition({
  options,
  rule,
  set,
  depth = 0,
}: {
  options: Option[];
  rule: Rule;
  set: (rule: Rule) => void;
  depth?: number;
}) {
  if ("rules" in rule)
    return (
      <div className="space-y-2 border-l border-chrome-600 pl-2">
        <Pick
          label="Match"
          value={rule.match}
          items={["all", "any"] as const}
          set={(match) => set({ ...rule, match })}
        />
        {rule.rules.map((child, i) => (
          <div key={i} className="border-t border-chrome-700 pt-2">
            <Condition
              options={options}
              rule={child}
              set={(r) => set({ ...rule, rules: replace(rule.rules, i, r) })}
              depth={depth + 1}
            />
            {rule.rules.length > 1 && (
              <Action label="Remove condition" run={() => set({ ...rule, rules: replace(rule.rules, i) })} />
            )}
          </div>
        ))}
        <Action label="Add condition" run={() => set({ ...rule, rules: [...rule.rules, comparison(options)] })} />
        {depth < 7 && <Action label="Add group" run={() => set({ ...rule, rules: [...rule.rules, group(options)] })} />}
      </div>
    );
  const option = options.find((o) => o.name === rule.option);
  const allowed = choices(option);
  return (
    <div className="space-y-2">
      <div className={pair}>
        <Pick
          label="Option"
          value={rule.option}
          items={options.filter((o) => o.type !== "dict").map((o) => o.name)}
          set={(option) => set({ option, op: "=", value: "" })}
        />
        <Pick
          label="Operator"
          value={rule.op}
          items={option && ["int", "float"].includes(option.type) ? operators : ["=", "!=", "in"]}
          set={(op) => set({ ...rule, op, value: "" })}
        />
      </div>
      {allowed.length && rule.op !== "in" ? (
        <Pick label="Value" items={allowed} value={rule.value} set={(value) => set({ ...rule, value })} />
      ) : (
        <Text
          label={rule.op === "in" ? "Values, comma separated" : "Value"}
          value={rule.value}
          set={(value) => set({ ...rule, value })}
        />
      )}
    </div>
  );
}

function OptionRow({
  o,
  options,
  change,
  remove,
}: {
  o: Option;
  options: Option[];
  change: (patch: Partial<Option>) => void;
  remove: () => void;
}) {
  const defaults = o.defaults ?? [];
  return (
    <div className={row}>
      <div className={pair}>
        <Text label="Option name" value={o.name} set={(name) => change({ name })} />
        <Pick
          label="Data type"
          items={kinds}
          value={o.type}
          set={(type) => change({ type, default: "", min: "", max: "", choices: "" })}
        />
      </div>
      <Text label="Description" value={o.description} set={(description) => change({ description })} />
      {o.type === "bool" ? (
        <Pick
          label="Default"
          value={o.default ?? ""}
          items={["", "true", "false"]}
          set={(value) => change({ default: value })}
        />
      ) : (
        <Text
          label="Default"
          value={o.default}
          hint={o.type === "dict" ? "JSON object" : "Unset"}
          set={(value) => change({ default: value })}
        />
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!o.required} onChange={(e) => change({ required: e.target.checked })} />
        Required
      </label>
      {["float", "int"].includes(o.type) && (
        <div className={pair}>
          <Text label="Minimum" value={o.min} set={(min) => change({ min })} />
          <Text label="Maximum" value={o.max} set={(max) => change({ max })} />
        </div>
      )}
      {o.type !== "dict" && o.type !== "bool" && (
        <Text label="Allowed values, comma separated" value={o.choices} set={(choices) => change({ choices })} />
      )}
      {defaults.map((d, i) => (
        <div key={i} className={row}>
          <Text
            label="Use this default when"
            value={d.value}
            set={(value) => change({ defaults: replace(defaults, i, { ...d, value }) })}
          />
          <Condition
            options={options}
            rule={d.when}
            set={(when) => change({ defaults: replace(defaults, i, { ...d, when }) })}
          />
          <Action label="Remove default rule" run={() => change({ defaults: replace(defaults, i) })} />
        </div>
      ))}
      {options.some((other) => other !== o && other.type !== "dict") && (
        <Action
          label="Add default rule"
          run={() =>
            change({ defaults: [...defaults, { when: group(options.filter((other) => other !== o)), value: "" }] })
          }
        />
      )}
      <Action label="Remove option" run={remove} />
    </div>
  );
}

interface InstanceOptionsProps {
  config: NonNullable<ElementDraftSnapshot["configuration"]>;
  set: (name: string, value: string) => void;
}

function OptionControl({ field, set }: {
  field: ReturnType<typeof optionField>;
  set: InstanceOptionsProps["set"];
}) {
  // Clearing removes the override immediately, but leave the field empty
  // until blur so a replacement can be typed without appending to the default.
  const [cleared, setCleared] = useState(false);
  const { name, value, choices } = field;
  return (
    <div className="space-y-1">
      <label className={caption}>
        <span className="font-mono">{name}</span>
        {field.required && " (required)"}
        {choices.length ? (
          <SelectField
            aria-label={name}
            wrapperClassName="w-full"
            className={control}
            value={value}
            onChange={(e) => set(name, e.target.value)}
          >
            <option value="">{value ? "Type default" : "Unset"}</option>
            {choices.map((c) => <option key={c}>{c}</option>)}
          </SelectField>
        ) : (
          <input
            className={control}
            aria-label={name}
            value={cleared ? "" : value}
            autoCapitalize="off"
            spellCheck={false}
            onChange={(e) => {
              setCleared(e.target.value === "");
              set(name, e.target.value);
            }}
            onBlur={() => setCleared(false)}
          />
        )}
      </label>
      <p className="break-words text-xs text-chrome-300">{field.hint}</p>
    </div>
  );
}

export function OptionFields({ config, set }: InstanceOptionsProps) {
  return (
    <section id="element-options" tabIndex={-1} className="mb-4 space-y-2">
      {!!config.fields.length && <h3 className="label-section text-chrome-400">Options</h3>}
      {config.fields.map(field => <OptionControl key={field.name} field={field} set={set} />)}
    </section>
  );
}

export function InstanceOptions({ config, set }: InstanceOptionsProps) {
  return (
    <div className="mb-4 space-y-2">
      <OptionFields config={config} set={set} />
      {config.error && (
        <p role="alert" className="text-xs text-error-400">
          {config.error}
        </p>
      )}
      {config.warning && (
        <p role="status" className="break-words text-xs text-warning-400">
          {config.warning}
        </p>
      )}
      {Object.entries(config.shapes).map(([name, shape]) => (
        <p key={name} className="break-words font-mono text-xs">
          {name} [{shape.join(" × ")}]
        </p>
      ))}
    </div>
  );
}

export function ConfigurationPreview({ definition }: { definition: Definition }) {
  const [values, setValues] = useState<Choices>({});
  const result = resolveConfiguration(definition, values);
  return (
    <section className={row}>
      <h4 className="label-section text-chrome-400">Preview</h4>
      {definition.configuration?.options.map((o, i) => (
        <OptionControl
          key={i}
          field={optionField(o, values, result)}
          set={(name, value) => {
            const next = { ...values, [name]: value };
            if (!value) delete next[name];
            setValues(next);
          }}
        />
      ))}
      <Action label="Reset preview" run={() => setValues({})} />
      <div aria-live="polite" className="space-y-1 text-xs">
        {result.errors.length ? (
          <p className="text-error-400">{result.errors.join(" ")}</p>
        ) : (
          (["inputs", "outputs"] as const).map((side) => (
            <p key={side}>
              <span className="capitalize">{side}</span>{" "}
              <span className="break-words font-mono">
                {result[side]
                  .map((n) => (result.shapes[n] ? n + " [" + result.shapes[n].join(" × ") + "]" : n))
                  .join(", ") || "—"}
              </span>
            </p>
          ))
        )}
      </div>
    </section>
  );
}

export function ConfigurationEditor({
  definition,
  change,
}: {
  definition: Definition;
  change: (c: Configuration) => void;
}) {
  const c = definition.configuration ?? emptyConfiguration();
  const { options, variables, exclusions } = c;
  const error = configurationError(definition);
  const update = (patch: Partial<Configuration>) => change({ ...c, ...patch });
  const add = (side: Variable["side"]) => update({ variables: [...variables, { side, name: "" }] });
  return (
    <section id="template-configuration" tabIndex={-1} className="my-4 space-y-2">
      <h3 className="label-section text-chrome-400">Options</h3>
      {options.map((o, i) => (
        <OptionRow
          key={i}
          o={o}
          options={options}
          change={(patch) => update({ options: replace(options, i, { ...o, ...patch }) })}
          remove={() => update({ options: replace(options, i) })}
        />
      ))}
      <Action label="Add option" run={() => update({ options: [...options, { name: "", type: "bool" }] })} />
      <h3 id="variable-rules" className="label-section pt-2 text-chrome-400">
        Variable rules
      </h3>
      {variables.map((v, i) => {
        const patch = (p: Partial<Variable>) => update({ variables: replace(variables, i, { ...v, ...p }) });
        return (
          <div key={i} className={row}>
            <Text
              label={v.side === "input" ? "Input name" : "Output name"}
              value={v.name}
              set={(name) => patch({ name })}
            />
            <div className={pair}>
              <Text label="Shape" hint="e.g. n, 3" value={v.shape} set={(shape) => patch({ shape })} />
              <Text label="Repeat" hint="e.g. n" value={v.repeat} set={(repeat) => patch({ repeat })} />
            </div>
            {v.when && <Condition options={options} rule={v.when} set={(when) => patch({ when })} />}
            <Action
              label={v.when ? "Make unconditional" : "Add condition"}
              run={() => patch({ when: v.when ? undefined : group(options) })}
            />
            <Action label={"Remove " + v.side} run={() => update({ variables: replace(variables, i) })} />
          </div>
        );
      })}
      <Action label="Add input rule" run={() => add("input")} />
      <Action label="Add output rule" run={() => add("output")} />
      {exclusions.map((x, i) => (
        <div className={row} key={i}>
          <Text
            label="Incompatible combination message"
            value={x.message}
            set={(message) => update({ exclusions: replace(exclusions, i, { ...x, message }) })}
          />
          <Condition
            options={options}
            rule={x.when}
            set={(when) => update({ exclusions: replace(exclusions, i, { ...x, when }) })}
          />
          <Action label="Remove exclusion" run={() => update({ exclusions: replace(exclusions, i) })} />
        </div>
      ))}
      {!!options.length && (
        <Action
          label="Exclude combination"
          run={() => update({ exclusions: [...exclusions, { message: "", when: group(options) }] })}
        />
      )}
      {error ? (
        <p className="text-xs text-error-400" role="alert">
          {error}
        </p>
      ) : (
        hasRules(c) && <ConfigurationPreview definition={definition} />
      )}
    </section>
  );
}
