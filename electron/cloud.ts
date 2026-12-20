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

import { app, BrowserWindow, ipcMain, net, safeStorage, session } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { promises as fs } from "node:fs";
import { join } from "node:path";
import { CloudKitError, createCloudKitClient, isRecordName } from "./cloudkit";
import type { CloudKitClient, CloudKitConfig, FetchLike, SessionStore } from "./cloudkit";
import { isAllowedSignInURL, isCallbackURL, tokenFromCallback } from "./cloudSignInPolicy";
import { createSessionStore } from "./sessionStore";
import { MAX_CLOUD_DOCUMENT_BYTES, isCloudProviderId } from "./cloudTypes";
import type { CloudAccount, CloudProviderId, CloudResult, CloudWriteRequest } from "./cloudTypes";
import { assertTrustedSender } from "./ipcSecurity";

/**
 * iCloud for the desktop app, through CloudKit Web Services.
 *
 * Everything that touches the network or the session lives here, in the main
 * process. The renderer asks for documents over IPC and never sees a token, so
 * its CSP stays closed to every remote host.
 */

export const ICLOUD_CONTAINER = "iCloud.com.clupp.prelude";

/** The project page; the sign-in window stops before ever loading it. */
const DEFAULT_CALLBACK_URL = "https://chrislupp.github.io/Prelude/cloudkit-callback";

function cloudKitConfig(): (CloudKitConfig & { callbackURL: string }) | null {
  const apiToken = import.meta.env.MAIN_VITE_CLOUDKIT_API_TOKEN?.trim();
  if (!apiToken) return null;
  const environment = import.meta.env.MAIN_VITE_CLOUDKIT_ENVIRONMENT?.trim();
  return {
    containerId: ICLOUD_CONTAINER,
    apiToken,
    environment:
      environment === "development" || environment === "production"
        ? environment
        : app.isPackaged
          ? "production"
          : "development",
    callbackURL: import.meta.env.MAIN_VITE_CLOUDKIT_CALLBACK_URL?.trim() || DEFAULT_CALLBACK_URL,
  };
}

/**
 * The session token, kept in the app's userData directory — not in the
 * app-data directory, which the renderer may read. See `createSessionStore`
 * for when it reaches the keychain.
 */
function sessionStore(): SessionStore {
  const dir = app.getPath("userData");
  return createSessionStore(join(dir, "icloud-session"), dir, safeStorage, fs);
}

/**
 * Shows Apple's sign-in page and resolves to the token it hands back, or null
 * if the window is closed first.
 *
 * The window is an ordinary one, with a title bar and a close button, and it
 * is not modal. A modal child is attached to its parent as a sheet on macOS,
 * which has neither, so a user who thought better of signing in could leave
 * only by quitting the app. It is left by its close button or by Escape.
 */
function runSignInWindow(signInURL: string, callbackURL: string, parent: BrowserWindow | null): Promise<string | null> {
  if (!isAllowedSignInURL(signInURL)) return Promise.reject(new Error("iCloud offered an unexpected sign-in page."));

  // In memory: nothing from the sign-in page outlives the window except the
  // token it produced.
  const signInSession = session.fromPartition(`icloud-sign-in-${Date.now()}`, { cache: false });
  signInSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  signInSession.setPermissionCheckHandler(() => false);

  const win = new BrowserWindow({
    title: "Sign in to iCloud",
    width: 520,
    height: 680,
    // A child, so it stays in front of the window that asked for it.
    parent: parent ?? undefined,
    modal: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    webPreferences: {
      session: signInSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  return new Promise((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      resolve(token);
      if (!win.isDestroyed()) win.close();
    };

    // Catches the callback however it is reached — a redirect, a script, a
    // link — and cancels it, so the token never goes over the network.
    signInSession.webRequest.onBeforeRequest((details, callback) => {
      if (isCallbackURL(details.url, callbackURL)) {
        callback({ cancel: true });
        finish(tokenFromCallback(details.url, callbackURL));
        return;
      }
      callback({ cancel: details.resourceType === "mainFrame" && !isAllowedSignInURL(details.url) });
    });

    const guard = (event: Electron.Event, url: string) => {
      if (isCallbackURL(url, callbackURL)) {
        event.preventDefault();
        finish(tokenFromCallback(url, callbackURL));
      } else if (!isAllowedSignInURL(url)) {
        event.preventDefault();
      }
    };
    win.webContents.on("will-navigate", guard);
    win.webContents.on("will-redirect", guard);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    // Escape leaves, as it does any dialog.
    win.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || input.key !== "Escape") return;
      event.preventDefault();
      finish(null);
    });
    win.on("closed", () => finish(null));

    void win.loadURL(signInURL);
  });
}

function failure(error: unknown): CloudResult<never> {
  if (error instanceof CloudKitError) return { ok: false, code: error.code, message: error.message };
  return { ok: false, code: "failed", message: error instanceof Error ? error.message : String(error) };
}

async function settle<T>(work: () => Promise<T>): Promise<CloudResult<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return failure(error);
  }
}

function assertWriteRequest(value: unknown): CloudWriteRequest {
  const request = value as Partial<CloudWriteRequest> | null;
  if (!request || typeof request !== "object") throw new Error("Invalid cloud write");
  if (typeof request.name !== "string" || request.name.length === 0 || request.name.length > 255) {
    throw new Error("Invalid document name");
  }
  if (typeof request.content !== "string" || request.content.length > MAX_CLOUD_DOCUMENT_BYTES * 4) {
    throw new Error("Invalid document contents");
  }
  if (request.id !== undefined && !isRecordName(request.id)) throw new Error("Invalid document id");
  if (request.changeTag !== undefined && (typeof request.changeTag !== "string" || request.changeTag.length > 128)) {
    throw new Error("Invalid change tag");
  }
  return { id: request.id, name: request.name, content: request.content, changeTag: request.changeTag };
}

/** The providers this build can reach, for the renderer's capability record. */
export function availableCloudProviders(): CloudProviderId[] {
  return cloudKitConfig() ? ["icloud"] : [];
}

/** The providers this build could reach with credentials it was not given. */
export function unconfiguredCloudProviders(): CloudProviderId[] {
  return cloudKitConfig() ? [] : ["icloud"];
}

export function registerCloudIpc(): void {
  const config = cloudKitConfig();
  const client: CloudKitClient | null = config
    ? createCloudKitClient(config, sessionStore(), net.fetch as unknown as FetchLike)
    : null;

  /** Validates the sender and the provider, then runs `work` against the client. */
  const handle = <A extends unknown[], T>(
    channel: string,
    work: (client: CloudKitClient, event: IpcMainInvokeEvent, ...args: A) => Promise<T>,
  ) => {
    ipcMain.handle(channel, async (event, provider: unknown, ...args: unknown[]): Promise<CloudResult<T>> => {
      assertTrustedSender(event);
      if (!isCloudProviderId(provider)) throw new Error("Unknown cloud provider");
      if (!client) return { ok: false, code: "notConfigured", message: "This build of Prelude was made without iCloud." };
      return settle(() => work(client, event, ...(args as A)));
    });
  };

  handle("cloud:account", (c) => c.account());

  // A second request while the window is up joins the first rather than
  // opening another window over it.
  let signingIn: Promise<CloudAccount> | null = null;
  handle("cloud:signIn", (c, event) => {
    signingIn ??= (async () => {
      const signInURL = await c.signInURL();
      const token = await runSignInWindow(signInURL, config!.callbackURL, BrowserWindow.fromWebContents(event.sender));
      return token ? c.completeSignIn(token) : c.account();
    })().finally(() => {
      signingIn = null;
    });
    return signingIn;
  });

  handle("cloud:signOut", (c) => c.signOut());
  handle("cloud:list", (c) => c.list());

  handle("cloud:read", (c, _event, id: unknown) => {
    if (!isRecordName(id)) throw new Error("Invalid document id");
    return c.read(id);
  });

  handle("cloud:write", (c, _event, request: unknown) => c.write(assertWriteRequest(request)));

  handle("cloud:remove", (c, _event, id: unknown, changeTag: unknown) => {
    if (!isRecordName(id)) throw new Error("Invalid document id");
    if (changeTag !== undefined && (typeof changeTag !== "string" || changeTag.length > 128)) {
      throw new Error("Invalid change tag");
    }
    return c.remove(id, changeTag);
  });
}
