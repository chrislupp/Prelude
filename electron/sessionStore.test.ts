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

import { describe, it, expect, vi } from "vitest";
import { createSessionStore } from "./sessionStore";
import type { TokenCipher, TokenFiles } from "./sessionStore";

const FILE = "/user-data/icloud-session";

function setup(stored: Buffer | null, cipherOverrides: Partial<TokenCipher> = {}) {
  const cipher: TokenCipher = {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((plain: string) => Buffer.from(`enc:${plain}`)),
    decryptString: vi.fn((encrypted: Buffer) => encrypted.toString().replace(/^enc:/, "")),
    ...cipherOverrides,
  };
  let contents = stored;
  const files: TokenFiles = {
    readFile: vi.fn(async () => {
      if (contents === null) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return contents;
    }),
    writeFile: vi.fn(async (_path: string, data: Buffer) => {
      contents = data;
    }),
    rm: vi.fn(async () => {
      contents = null;
    }),
    mkdir: vi.fn(async () => undefined),
  };
  return { store: createSessionStore(FILE, "/user-data", cipher, files), cipher, files };
}

describe("createSessionStore", () => {
  // On macOS any safeStorage call reaches the login keychain, and macOS asks
  // for a password whenever the binary is not one the entry trusts. Checking
  // availability before looking for a file put that dialog on every launch.
  it("leaves the keychain alone when there is no session to read", async () => {
    const { store, cipher } = setup(null);
    expect(await store.get()).toBeNull();
    expect(cipher.isEncryptionAvailable).not.toHaveBeenCalled();
    expect(cipher.decryptString).not.toHaveBeenCalled();
  });

  it("decrypts a stored session once and serves it from memory after", async () => {
    const { store, cipher } = setup(Buffer.from("enc:token-1"));
    expect(await store.get()).toBe("token-1");
    expect(await store.get()).toBe("token-1");
    expect(cipher.decryptString).toHaveBeenCalledTimes(1);
  });

  it("reads an undecryptable session as signed out", async () => {
    const { store } = setup(Buffer.from("garbage"), {
      decryptString: vi.fn(() => {
        throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      }),
    });
    expect(await store.get()).toBeNull();
  });

  it("signs out without the keychain", async () => {
    const { store, cipher, files } = setup(Buffer.from("enc:token-1"));
    await store.set(null);
    expect(files.rm).toHaveBeenCalledWith(FILE, { force: true });
    expect(cipher.isEncryptionAvailable).not.toHaveBeenCalled();
    expect(await store.get()).toBeNull();
  });

  it("encrypts a new token to the file, owner-only", async () => {
    const { store, files } = setup(null);
    await store.set("token-2");
    expect(files.writeFile).toHaveBeenCalledWith(FILE, Buffer.from("enc:token-2"), { mode: 0o600 });
    expect(await store.get()).toBe("token-2");
  });

  it("keeps a token in memory only where the OS offers no encryption", async () => {
    const { store, files } = setup(null, { isEncryptionAvailable: vi.fn(() => false) });
    await store.set("token-3");
    expect(files.writeFile).not.toHaveBeenCalled();
    expect(await store.get()).toBe("token-3");
  });
});
