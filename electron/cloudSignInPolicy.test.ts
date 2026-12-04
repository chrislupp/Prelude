// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
