// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { IpcMainInvokeEvent } from "electron";

export const appScheme = "prelude";
export const appHost = "renderer";

export function isTrustedRendererUrl(url: string): boolean {
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    try {
      return new URL(url).origin === new URL(devUrl).origin;
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${appScheme}:` && parsed.host === appHost;
  } catch {
    return false;
  }
}

export function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const senderUrl = event.senderFrame?.url;
  if (!senderUrl || !isTrustedRendererUrl(senderUrl)) throw new Error("Untrusted IPC sender");
}
