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

/**
 * What the iCloud sign-in window may load, and how it recognizes that sign-in
 * is done. Kept apart from the window itself so the rules can be tested without
 * Electron.
 *
 * The window shows Apple's own sign-in page. It is a separate surface from the
 * app's renderer — its own in-memory session, no preload, sandboxed — and it
 * may only ever reach Apple's sign-in hosts. When Apple redirects to the
 * callback registered on the API token, that navigation is stopped before it
 * leaves the machine and the token is read off its query string.
 */

/** Hosts Apple's sign-in flow moves between. Anything else is refused. */
const SIGN_IN_HOST_SUFFIXES = [".apple.com", ".icloud.com", ".apple-cloudkit.com", ".cdn-apple.com"];

export function isAllowedSignInURL(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  return SIGN_IN_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) || host === suffix.slice(1));
}

/**
 * True for the callback registered on the API token, with or without a token,
 * so a bare return still ends sign-in. Matched on origin and path rather than
 * prefix, so a page at a longer path on the same host cannot pass for it.
 */
export function isCallbackURL(url: string, callbackURL: string): boolean {
  const trimmed = (path: string) => path.replace(/\/+$/, "");
  try {
    const parsed = new URL(url);
    const callback = new URL(callbackURL);
    return parsed.origin === callback.origin && trimmed(parsed.pathname) === trimmed(callback.pathname);
  } catch {
    return false;
  }
}

/**
 * The web auth token, if `url` is the callback. The service names it
 * `ckWebAuthToken`; some flows have been seen to send `ckSession` instead, so
 * both are accepted.
 */
export function tokenFromCallback(url: string, callbackURL: string): string | null {
  if (!isCallbackURL(url, callbackURL)) return null;
  const params = new URL(url).searchParams;
  const token = params.get("ckWebAuthToken") ?? params.get("ckSession");
  return token && token.length > 0 ? token : null;
}
