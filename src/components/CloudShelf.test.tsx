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
import { CloudError } from "../platform/types";

const fake = vi.hoisted(() => ({
  label: "iCloud",
  signIn: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../utils/desktop", async () => {
  const { CloudError } = await import("../platform/types");
  return { CloudError, cloudStore: () => fake };
});

vi.mock("../utils/cloudDocuments", () => ({
  listCloudDiagrams: () => fake.list(),
  deleteCloudDiagram: (path: string) => fake.remove(path),
  decodeCloudPath: (path: string) => ({ provider: "icloud", id: path.split(":")[3], name: path.split(":")[2] }),
}));

// The tiles are RecentFiles' business and tested there.
vi.mock("./RecentFiles", () => ({
  default: ({
    paths,
    onOpen,
    onDelete,
    deleteTitle,
  }: {
    paths: string[];
    onOpen: (p: string) => void;
    onDelete?: (p: string) => void;
    deleteTitle?: (name: string) => string;
  }) => (
    <ul data-testid="tiles">
      {paths.map((p) => (
        <li key={p}>
          <button title={p} onClick={() => onOpen(p)}>
            {p}
          </button>
          {onDelete && (
            <button title={deleteTitle?.(p) ?? "Delete"} onClick={() => onDelete(p)}>
              delete {p}
            </button>
          )}
        </li>
      ))}
    </ul>
  ),
}));

import CloudShelf from "./CloudShelf";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CloudShelf", () => {
  it("lists the diagrams in the cloud and opens the one picked", async () => {
    fake.list.mockResolvedValue(["cloud:icloud:Wing:a"]);
    const onOpen = vi.fn();
    render(<CloudShelf provider="icloud" onOpen={onOpen} />);
    await userEvent.click(await screen.findByText("cloud:icloud:Wing:a"));
    expect(onOpen).toHaveBeenCalledWith("cloud:icloud:Wing:a");
  });

  it("says so when the cloud holds nothing yet", async () => {
    fake.list.mockResolvedValue([]);
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    expect(await screen.findByTestId("cloud-shelf-empty")).toBeInTheDocument();
  });

  // Home draws the shelf only for a connected cloud, and connecting is
  // Settings' to do: the shelf has no sign-in of its own.
  it("draws nothing, and offers no sign-in, when the session turns out to have lapsed", async () => {
    fake.list.mockRejectedValue(new CloudError("signedOut", "Signed out"));
    const { container } = render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(fake.signIn).not.toHaveBeenCalled();
  });

  it("shows any other failure with a retry", async () => {
    fake.list.mockRejectedValueOnce(new CloudError("failed", "iCloud could not be reached")).mockResolvedValue([]);
    render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
    expect(await screen.findByTestId("cloud-shelf-error")).toHaveTextContent("could not be reached");
    await userEvent.click(screen.getByTestId("cloud-shelf-retry"));
    expect(await screen.findByTestId("cloud-shelf-empty")).toBeInTheDocument();
  });

  describe("deleting", () => {
    const wing = "cloud:icloud:Wing:a";
    const tail = "cloud:icloud:Tail:b";

    beforeEach(() => {
      fake.list.mockResolvedValue([wing, tail]);
    });

    it("asks first, naming the diagram and the cloud, then drops its tile and says so", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      fake.remove.mockResolvedValue(undefined);
      const onDeleted = vi.fn();
      render(<CloudShelf provider="icloud" onOpen={vi.fn()} onDeleted={onDeleted} />);
      await userEvent.click(await screen.findByText(`delete ${wing}`));
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Delete “Wing” from iCloud?"));
      expect(fake.remove).toHaveBeenCalledWith(wing);
      expect(onDeleted).toHaveBeenCalledWith(wing);
      expect(screen.queryByText(wing)).toBeNull();
      expect(screen.getByText(tail)).toBeInTheDocument();
    });

    it("leaves everything alone when the question is declined", async () => {
      vi.spyOn(window, "confirm").mockReturnValue(false);
      const onDeleted = vi.fn();
      render(<CloudShelf provider="icloud" onOpen={vi.fn()} onDeleted={onDeleted} />);
      await userEvent.click(await screen.findByText(`delete ${wing}`));
      expect(fake.remove).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(screen.getByText(wing)).toBeInTheDocument();
    });

    it("reports a refusal and reloads the list it was chosen from", async () => {
      vi.spyOn(window, "confirm").mockReturnValue(true);
      const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
      fake.remove.mockRejectedValue(new CloudError("conflict", "“Wing” was changed on another device"));
      const onDeleted = vi.fn();
      render(<CloudShelf provider="icloud" onOpen={vi.fn()} onDeleted={onDeleted} />);
      await userEvent.click(await screen.findByText(`delete ${wing}`));
      expect(alert).toHaveBeenCalledWith("“Wing” was changed on another device");
      expect(onDeleted).not.toHaveBeenCalled();
      expect(fake.list).toHaveBeenCalledTimes(2);
      expect(await screen.findByText(wing)).toBeInTheDocument();
    });

    it("names the cloud in each tile's delete tooltip", async () => {
      render(<CloudShelf provider="icloud" onOpen={vi.fn()} />);
      expect(await screen.findByText(`delete ${wing}`)).toHaveAttribute("title", `Delete “${wing}” from iCloud`);
    });
  });
});
