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
