// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, expect, it, vi } from "vitest";
import { createDialogTransport, type PreludeDialogPlugin } from "./preludeDialog";

const flush = () => new Promise((done) => setTimeout(done, 0));
function plugin(available: boolean | Error, choice: unknown = "cancel"): PreludeDialogPlugin {
  return {
    available: vi.fn(async () => { if (available instanceof Error) throw available; return { available }; }),
    ask: vi.fn(async () => ({ choice })) as PreludeDialogPlugin["ask"],
  };
}

describe("native dialog transport", () => {
  it("is unavailable until the shell answers, and where it says no", async () => {
    const no = plugin(false), transport = createDialogTransport(no);
    expect(transport.available()).toBe(false);
    await flush();
    expect(transport.available()).toBe(false);
    expect(await transport.ask({ kind: "unsavedChanges", name: "A" })).toBeNull();
    expect(no.ask).not.toHaveBeenCalled();
  });

  it("is unavailable when the plugin is missing from an older shell", async () => {
    const transport = createDialogTransport(plugin(new Error("not implemented")));
    await flush();
    expect(transport.available()).toBe(false);
  });

  it("passes the question and returns the choice", async () => {
    const yes = plugin(true, "save"), transport = createDialogTransport(yes);
    await flush();
    expect(transport.available()).toBe(true);
    expect(await transport.ask({ kind: "unsavedChanges", name: "Specimen" })).toBe("save");
    expect(yes.ask).toHaveBeenCalledWith({ kind: "unsavedChanges", name: "Specimen" });
  });

  it("reads an answer the question does not offer as Cancel", async () => {
    const transport = createDialogTransport(plugin(true, "save"));
    await flush();
    expect(await transport.ask({ kind: "discardRecovery", name: "A" })).toBe("cancel");
    const odd = createDialogTransport(plugin(true, "explode"));
    await flush();
    expect(await odd.ask({ kind: "unsavedChanges", name: "A" })).toBe("cancel");
  });

  it("returns null when the shell fails to present, so the caller can fall back", async () => {
    const failing = plugin(true);
    failing.ask = vi.fn(async () => { throw new Error("UNAVAILABLE"); });
    const transport = createDialogTransport(failing);
    await flush();
    expect(await transport.ask({ kind: "discardRecovery", name: "A" })).toBeNull();
  });
});
