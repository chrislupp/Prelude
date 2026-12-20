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
import { CloudError } from "../platform/types";

const fake = vi.hoisted(() => ({
  label: "iCloud",
  accountManagement: "app" as "app" | "system",
  account: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("./desktop", async () => {
  const { CloudError } = await import("../platform/types");
  return { CloudError, cloudProviders: () => ["icloud"], cloudStore: () => fake };
});

import {
  cloudAccounts,
  connectedCloudProviders,
  isCloudConnected,
  refreshCloudAccount,
  resetCloudAccounts,
  signInToCloud,
  signOutOfCloud,
  subscribeCloudAccounts,
  withCloudAccount,
} from "./cloudAccounts";

beforeEach(() => {
  vi.resetAllMocks();
  resetCloudAccounts();
  fake.accountManagement = "app";
});

describe("cloud accounts", () => {
  it("treats a cloud that has not answered as not connected", () => {
    expect(isCloudConnected("icloud")).toBe(false);
    expect(connectedCloudProviders()).toEqual([]);
  });

  it("is connected once the host says the account is signed in", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    await refreshCloudAccount("icloud");
    expect(isCloudConnected("icloud")).toBe(true);
    expect(connectedCloudProviders()).toEqual(["icloud"]);
  });

  it("calls an account it cannot ask about unavailable, with the reason", async () => {
    fake.account.mockRejectedValue(new Error("The main process did not answer."));
    await expect(refreshCloudAccount("icloud")).resolves.toEqual({
      status: "unavailable",
      detail: "The main process did not answer.",
    });
    expect(isCloudConnected("icloud")).toBe(false);
  });

  it("tells subscribers when the answer changes, and only then", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCloudAccounts(listener);
    fake.account.mockResolvedValue({ status: "signedOut" });
    await refreshCloudAccount("icloud");
    await refreshCloudAccount("icloud");
    expect(listener).toHaveBeenCalledTimes(1);

    fake.signIn.mockResolvedValue({ status: "signedIn" });
    await signInToCloud("icloud");
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    await signOutOfCloud("icloud");
    expect(listener).toHaveBeenCalledTimes(2);
    expect(cloudAccounts().icloud).toEqual({ status: "signedOut" });
  });

  it("stays signed out when the sign-in window is closed", async () => {
    fake.signIn.mockResolvedValue({ status: "signedOut" });
    await expect(signInToCloud("icloud")).resolves.toEqual({ status: "signedOut" });
    expect(isCloudConnected("icloud")).toBe(false);
  });

  it("stays signed in when signing out fails", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    await refreshCloudAccount("icloud");
    fake.signOut.mockRejectedValue(new CloudError("failed", "The session could not be removed."));
    await expect(signOutOfCloud("icloud")).rejects.toThrow("could not be removed");
    expect(isCloudConnected("icloud")).toBe(true);
  });
});

describe("withCloudAccount", () => {
  it("records a session that an operation finds lapsed, and never signs in", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    await refreshCloudAccount("icloud");

    const work = vi.fn().mockRejectedValue(new CloudError("signedOut", "You are signed out of iCloud."));
    await expect(withCloudAccount("icloud", work)).rejects.toMatchObject({
      code: "signedOut",
      message: "You’re signed out of iCloud. Sign in again under Settings › Cloud.",
    });
    expect(work).toHaveBeenCalledTimes(1);
    expect(fake.signIn).not.toHaveBeenCalled();
    expect(isCloudConnected("icloud")).toBe(false);
  });

  it("leaves the account alone for any other failure", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    await refreshCloudAccount("icloud");
    await expect(
      withCloudAccount("icloud", () => Promise.reject(new CloudError("failed", "The network is unreachable."))),
    ).rejects.toMatchObject({ code: "failed" });
    expect(isCloudConnected("icloud")).toBe(true);
  });
});
