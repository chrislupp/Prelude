// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { SessionStore } from "./cloudkit";

/** The slice of Electron's `safeStorage` the store uses. */
export interface TokenCipher {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

/** The slice of `fs/promises` the store uses. */
export interface TokenFiles {
  readFile(path: string): Promise<Buffer>;
  writeFile(path: string, data: Buffer, options: { mode: number }): Promise<void>;
  rm(path: string, options: { force: boolean }): Promise<void>;
  mkdir(path: string, options: { recursive: boolean }): Promise<unknown>;
}

/**
 * The iCloud session token, encrypted with the OS keychain and kept in a file.
 * Where the OS offers no encryption (Linux without a keyring), the token lives
 * in memory only and sign-in lasts until quit.
 *
 * The keychain is reached only when there is a token to decrypt or one to
 * store. On macOS any `safeStorage` call — `isEncryptionAvailable` included —
 * fetches the key from the login keychain, and macOS asks for the user's
 * password whenever the binary asking is not one the keychain entry already
 * trusts: every launch of an ad-hoc–signed development build, and any build
 * after Electron is reinstalled. Checking availability before looking for the
 * file put that dialog in front of every launch, signed in or not, just to
 * draw the home screen.
 */
export function createSessionStore(file: string, dir: string, cipher: TokenCipher, files: TokenFiles): SessionStore {
  let cached: string | null | undefined;

  return {
    get: async () => {
      if (cached !== undefined) return cached;
      cached = null;
      let encrypted: Buffer;
      try {
        encrypted = await files.readFile(file);
      } catch {
        // No file: signed out, and nothing to ask the keychain for.
        return cached;
      }
      try {
        if (cipher.isEncryptionAvailable()) cached = cipher.decryptString(encrypted);
      } catch {
        // Unreadable — written under another key, or access was denied:
        // signed out.
      }
      return cached;
    },
    set: async (token) => {
      cached = token;
      try {
        if (token === null) await files.rm(file, { force: true });
        else if (cipher.isEncryptionAvailable()) {
          await files.mkdir(dir, { recursive: true });
          await files.writeFile(file, cipher.encryptString(token), { mode: 0o600 });
        }
      } catch (error) {
        console.warn("Could not persist the iCloud session:", error);
      }
    },
  };
}
