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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const host = vi.hoisted(() => ({
  providers: ["icloud"] as string[],
  unconfigured: [] as string[],
  forgetCloudRecents: vi.fn(),
  store: {
    label: "iCloud",
    accountManagement: "app" as "app" | "system",
    account: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
  },
}));

vi.mock("../utils/desktop", async () => {
  const { CloudError } = await import("../platform/types");
  return {
    CloudError,
    cloudProviders: () => host.providers,
    unconfiguredCloudProviders: () => host.unconfigured,
    cloudStore: () => host.store,
  };
});

vi.mock("../utils/diagramFile", () => ({ forgetCloudRecents: host.forgetCloudRecents }));

import CloudPanel from "./CloudPanel";
import { isCloudConnected, resetCloudAccounts } from "../utils/cloudAccounts";

beforeEach(() => {
  vi.resetAllMocks();
  resetCloudAccounts();
  host.providers = ["icloud"];
  host.unconfigured = [];
  host.store.accountManagement = "app";
  host.forgetCloudRecents.mockResolvedValue(undefined);
});

const status = () => screen.getByTestId("cloud-account-status-icloud");

describe("CloudPanel, where Prelude signs in itself", () => {
  it("offers Sign In alongside the account status without a caption", async () => {
    host.store.account.mockResolvedValue({ status: "signedOut" });
    render(<CloudPanel />);

    const button = await screen.findByTestId("cloud-sign-in-icloud");
    expect(button).toHaveTextContent(/^Sign In$/);
    expect(status()).toHaveTextContent("Not signed in");
    expect(screen.queryByTestId("cloud-account-note-icloud")).toBeNull();
    expect(screen.queryByTestId("cloud-sign-out-icloud")).toBeNull();
  });

  it("connects the cloud on signing in", async () => {
    host.store.account.mockResolvedValue({ status: "signedOut" });
    let finish!: (account: { status: "signedIn" }) => void;
    host.store.signIn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<CloudPanel />);

    await userEvent.click(await screen.findByTestId("cloud-sign-in-icloud"));
    // While Apple's window is up, the row says what it is waiting for.
    expect(screen.getByTestId("cloud-sign-in-icloud")).toBeDisabled();
    expect(status()).toHaveTextContent("Waiting for you to sign in");

    finish({ status: "signedIn" });
    expect(await screen.findByTestId("cloud-sign-out-icloud")).toHaveTextContent("Sign Out");
    expect(status()).toHaveTextContent("Signed in");
    expect(isCloudConnected("icloud")).toBe(true);
  });

  it("stays as it was when the sign-in window is closed", async () => {
    host.store.account.mockResolvedValue({ status: "signedOut" });
    host.store.signIn.mockResolvedValue({ status: "signedOut" });
    render(<CloudPanel />);

    await userEvent.click(await screen.findByTestId("cloud-sign-in-icloud"));
    await waitFor(() => expect(screen.getByTestId("cloud-sign-in-icloud")).toBeEnabled());
    expect(status()).toHaveTextContent("Not signed in");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why when signing in fails", async () => {
    host.store.account.mockResolvedValue({ status: "signedOut" });
    host.store.signIn.mockRejectedValue(new Error("iCloud could not be reached."));
    render(<CloudPanel />);

    await userEvent.click(await screen.findByTestId("cloud-sign-in-icloud"));
    expect(await screen.findByRole("alert")).toHaveTextContent("iCloud could not be reached.");
    expect(screen.getByTestId("cloud-sign-in-icloud")).toBeEnabled();
  });

  it("signs out, and takes the cloud's diagrams off Recent", async () => {
    host.store.account.mockResolvedValue({ status: "signedIn" });
    host.store.signOut.mockResolvedValue(undefined);
    render(<CloudPanel />);

    await userEvent.click(await screen.findByTestId("cloud-sign-out-icloud"));
    expect(await screen.findByTestId("cloud-sign-in-icloud")).toBeInTheDocument();
    expect(host.store.signOut).toHaveBeenCalledOnce();
    expect(host.forgetCloudRecents).toHaveBeenCalledWith("icloud");
    expect(isCloudConnected("icloud")).toBe(false);
  });

  it("shows why the cloud cannot be used when signing in would not help", async () => {
    host.store.account.mockResolvedValue({ status: "unavailable", detail: "iCloud is restricted on this device." });
    render(<CloudPanel />);
    await waitFor(() => expect(status()).toHaveTextContent("iCloud is restricted on this device."));
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("CloudPanel, where the system holds the account", () => {
  beforeEach(() => {
    host.store.accountManagement = "system";
  });

  it("points to the Settings app when signed out, with nothing to press", async () => {
    host.store.account.mockResolvedValue({ status: "signedOut" });
    render(<CloudPanel />);
    await waitFor(() => expect(status()).toHaveTextContent("Not signed in"));
    expect(screen.getByTestId("cloud-account-note-icloud")).toHaveTextContent(/Apple Account in the Settings app/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers no sign-out for an account the device is signed in to", async () => {
    host.store.account.mockResolvedValue({ status: "signedIn" });
    render(<CloudPanel />);
    await waitFor(() => expect(status()).toHaveTextContent("On"));
    expect(screen.queryByRole("button")).toBeNull();
    expect(host.store.signOut).not.toHaveBeenCalled();
  });
});

describe("CloudPanel in a build without credentials", () => {
  it("says the cloud is not set up, and offers nothing", () => {
    host.providers = [];
    host.unconfigured = ["icloud"];
    render(<CloudPanel />);
    expect(screen.getByTestId("cloud-unconfigured-icloud")).toHaveTextContent("Not set up");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
