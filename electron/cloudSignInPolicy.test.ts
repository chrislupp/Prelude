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

import { describe, it, expect } from "vitest";
import { isAllowedSignInURL, isCallbackURL, tokenFromCallback } from "./cloudSignInPolicy";
import { parseCloudProviders, CLOUD_PROVIDERS_ARG, CLOUD_UNCONFIGURED_ARG } from "./cloudTypes";

const callback = "https://chrislupp.github.io/Prelude/cloudkit-callback";

describe("isAllowedSignInURL", () => {
  it("allows Apple's sign-in hosts over https", () => {
    expect(isAllowedSignInURL("https://idmsa.apple.com/IDMSWebAuth/signin")).toBe(true);
    expect(isAllowedSignInURL("https://appleid.apple.com/")).toBe(true);
    expect(isAllowedSignInURL("https://setup.icloud.com/x")).toBe(true);
  });

  it("refuses everything else, including look-alikes and plain http", () => {
    expect(isAllowedSignInURL("http://idmsa.apple.com/")).toBe(false);
    expect(isAllowedSignInURL("https://apple.com.example.org/")).toBe(false);
    expect(isAllowedSignInURL("https://notapple.com/")).toBe(false);
    expect(isAllowedSignInURL("prelude://renderer/index.html")).toBe(false);
    expect(isAllowedSignInURL("not a url")).toBe(false);
  });
});

describe("callback", () => {
  it("reads the token off the registered callback", () => {
    expect(tokenFromCallback(`${callback}?ckWebAuthToken=abc%2B%3D`, callback)).toBe("abc+=");
    expect(tokenFromCallback(`${callback}/?ckSession=xyz`, callback)).toBe("xyz");
  });

  it("ignores a different page on the same host, and other hosts", () => {
    expect(tokenFromCallback(`${callback}-evil?ckWebAuthToken=abc`, callback)).toBeNull();
    expect(tokenFromCallback("https://example.org/Prelude/cloudkit-callback?ckWebAuthToken=abc", callback)).toBeNull();
    expect(isCallbackURL(`${callback}/more`, callback)).toBe(false);
  });

  it("recognizes a return without a token, so the window still closes", () => {
    expect(isCallbackURL(callback, callback)).toBe(true);
    expect(tokenFromCallback(callback, callback)).toBeNull();
  });
});

describe("parseCloudProviders", () => {
  it("reads the providers the main process passed, dropping unknown names", () => {
    expect(parseCloudProviders(["x", `${CLOUD_PROVIDERS_ARG}icloud,dropbox`])).toEqual(["icloud"]);
    expect(parseCloudProviders([`${CLOUD_PROVIDERS_ARG}`])).toEqual([]);
    expect(parseCloudProviders([])).toEqual([]);
  });

  it("reads the unconfigured list from its own argument", () => {
    const argv = [`${CLOUD_PROVIDERS_ARG}`, `${CLOUD_UNCONFIGURED_ARG}icloud`];
    expect(parseCloudProviders(argv)).toEqual([]);
    expect(parseCloudProviders(argv, CLOUD_UNCONFIGURED_ARG)).toEqual(["icloud"]);
  });
});
