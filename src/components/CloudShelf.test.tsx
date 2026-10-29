// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CloudError } from "../platform/types";

const fake = vi.hoisted(() => ({
  label: "iCloud",
  accountManagement: "app" as "app" | "system",
  account: vi.fn(),
  signIn: vi.fn(),
  list: vi.fn(),
}));

vi.mock("../utils/desktop", async () => {
  const { CloudError } = await import("../platform/types");
  return { CloudError, cloudStore: () => fake };
});

vi.mock("../utils/cloudDocuments", () => ({
  listCloudDiagrams: () => fake.list(),
}));

// The tiles are RecentFiles' business and tested there.
vi.mock("./RecentFiles", () => ({
  default: ({ paths, onOpen }: { paths: string[]; onOpen: (p: string) => void }) => (
    <ul data-testid="tiles">
      {paths.map((p) => (
        <li key={p}>
          <button title={p} onClick={() => onOpen(p)}>
            {p}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

import CloudShelf from "./CloudShelf";

beforeEach(() => {
  vi.clearAllMocks();
  fake.accountManagement = "app";
});

describe("CloudShelf", () => {
  it("lists the diagrams in the cloud and opens the one picked", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    fake.list.mockResolvedValue(["cloud:icloud:Wing:a"]);
    const onOpen = vi.fn();
    render(<CloudShelf provider="icloud" onOpen={onOpen} />);
    await userEvent.click(await screen.findByText("cloud:icloud:Wing:a"));
    expect(onOpen).toHaveBeenCalledWith("cloud:icloud:Wing:a");
  });

  it("says so when the cloud holds nothing yet", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    fake.list.mockResolvedValue([]);
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    expect(await screen.findByTestId("cloud-shelf-empty")).toBeInTheDocument();
  });

  it("offers sign-in where the app owns the account, then lists", async () => {
    fake.account.mockResolvedValueOnce({ status: "signedOut" }).mockResolvedValue({ status: "signedIn" });
    fake.signIn.mockResolvedValue({ status: "signedIn" });
    fake.list.mockResolvedValue(["cloud:icloud:Wing:a"]);
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    await userEvent.click(await screen.findByTestId("cloud-shelf-sign-in"));
    expect(await screen.findByTestId("tiles")).toBeInTheDocument();
  });

  it("points to Settings where the system owns the account", async () => {
    fake.accountManagement = "system";
    fake.account.mockResolvedValue({ status: "signedOut" });
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    expect(await screen.findByTestId("cloud-shelf-system-signed-out")).toBeInTheDocument();
    expect(screen.queryByTestId("cloud-shelf-sign-in")).toBeNull();
  });

  it("treats a lapsed session found while listing as signed out", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    fake.list.mockRejectedValue(new CloudError("signedOut", "Signed out"));
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    expect(await screen.findByTestId("cloud-shelf-sign-in")).toBeInTheDocument();
  });

  it("shows any other failure with a retry", async () => {
    fake.account.mockResolvedValue({ status: "signedIn" });
    fake.list.mockRejectedValueOnce(new CloudError("failed", "iCloud could not be reached")).mockResolvedValue([]);
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    expect(await screen.findByTestId("cloud-shelf-error")).toHaveTextContent("could not be reached");
    await userEvent.click(screen.getByTestId("cloud-shelf-retry"));
    expect(await screen.findByTestId("cloud-shelf-empty")).toBeInTheDocument();
  });
});
