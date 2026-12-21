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

import { afterEach, expect, test } from "bun:test";
import { bundledRelease, downloadUrl, DOWNLOADS, fetchRelease } from "../src/lib/release.ts";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const beta = "0.9.0-beta.1";
const base = "https://github.com/example/Prelude/releases";
const response = (tag) => Response.json({ tag_name: tag, html_url: base + "/tag/" + tag, assets: [] });

test("prerelease links stay on the bundled tag when the API is blocked or returns a stable release", async () => {
  const bundled = bundledRelease("example", "Prelude", beta);
  expect(bundled.pageUrl).toBe(base + "/tag/" + beta);
  for (const spec of Object.values(DOWNLOADS)) {
    expect(downloadUrl(spec, bundled, "example", "Prelude")).toBe(base + "/download/" + beta + "/" + spec.fileName(beta));
  }
  globalThis.fetch = async () => { throw new Error("offline"); };
  expect(await fetchRelease("example", "Prelude", beta)).toBeNull();
  globalThis.fetch = async () => response("0.8.0");
  expect(await fetchRelease("example", "Prelude", beta)).toBeNull();
});

test("refreshes prereleases by tag and stable builds from latest", async () => {
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(url);
    return response(url.endsWith("/latest") ? "0.9.0" : beta);
  };
  expect((await fetchRelease("example", "Prelude", beta)).version).toBe(beta);
  expect((await fetchRelease("example", "Prelude", "0.8.0")).version).toBe("0.9.0");
  expect(calls).toEqual([
    "https://api.github.com/repos/example/Prelude/releases/tags/" + beta,
    "https://api.github.com/repos/example/Prelude/releases/latest",
  ]);
});
