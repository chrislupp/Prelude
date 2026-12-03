// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
