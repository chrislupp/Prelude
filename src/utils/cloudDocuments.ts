// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { isCloudProviderId } from "../../electron/cloudTypes";
import { CloudError, cloudStore } from "./desktop";
import type { CloudDocumentInfo, CloudProviderId, CloudStore } from "./desktop";

/**
 * Diagrams kept in a cloud, addressed the way the rest of the app addresses a
 * file: by one string. That string is what the editor holds as the open
 * document's path and what the recent list stores, so a cloud diagram reopens,
 * saves in place, and appears in Recent with nothing else having to know.
 *
 * `cloud:<provider>:<name>:<id>`. The name rides along, URI-encoded, because
 * the recent list draws it without asking the network. The id alone is the
 * identity — two paths differing only in name are the same document.
 */

const PREFIX = "cloud:";

export function isCloudPath(path: string): boolean {
  return path.startsWith(PREFIX);
}

export function encodeCloudPath(provider: CloudProviderId, id: string, name: string): string {
  return `${PREFIX}${provider}:${encodeURIComponent(name)}:${id}`;
}

export function decodeCloudPath(path: string): { provider: CloudProviderId; id: string; name: string } | null {
  if (!isCloudPath(path)) return null;
  const [provider, name, ...rest] = path.slice(PREFIX.length).split(":");
  const id = rest.join(":");
  if (!isCloudProviderId(provider) || name === undefined || !id) return null;
  try {
    return { provider, id, name: decodeURIComponent(name) };
  } catch {
    return null;
  }
}

/** What makes two stored paths the same document. */
export function documentIdentity(path: string): string {
  const cloud = decodeCloudPath(path);
  return cloud ? `${PREFIX}${cloud.provider}:${cloud.id}` : path;
}

/**
 * The version of each document last read or written in this session, so the
 * next save of it is refused if someone else saved in between. A document not
 * in here — one restored from Recent and saved without being read, which the
 * editor never does — is written unconditionally.
 */
const changeTags = new Map<string, string>();

function remember(provider: CloudProviderId, info: CloudDocumentInfo): string {
  changeTags.set(`${provider}:${info.id}`, info.changeTag);
  return encodeCloudPath(provider, info.id, info.name);
}

/**
 * Runs `work`, and if the session has lapsed, signs in once and runs it again.
 * Only where the app owns the account: a system account cannot be signed into
 * from here, so its `signedOut` goes straight back to the caller.
 */
async function withSession<T>(store: CloudStore, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof CloudError) || error.code !== "signedOut" || store.accountManagement !== "app") throw error;
    const account = await store.signIn();
    if (account.status !== "signedIn") throw error;
    return work();
  }
}

/** Resolves to null when the document is gone. */
export async function readCloudDiagram(path: string): Promise<{ path: string; content: string } | null> {
  const target = decodeCloudPath(path);
  if (!target) return null;
  const document = await cloudStore(target.provider).read(target.id);
  if (!document) return null;
  // Re-encoded: the name may have changed on another device.
  return { path: remember(target.provider, document), content: document.content };
}

/** Saves over the document `path` names. Resolves to its path afterwards. */
export async function saveCloudDiagram(path: string, content: string): Promise<string> {
  const target = decodeCloudPath(path);
  if (!target) throw new CloudError("failed", "Not a cloud document.");
  const store = cloudStore(target.provider);
  const info = await withSession(store, () =>
    store.write({
      id: target.id,
      name: target.name,
      content,
      changeTag: changeTags.get(`${target.provider}:${target.id}`),
    }),
  );
  return remember(target.provider, info);
}

/** Saves a new document. Resolves to its path. */
export async function createCloudDiagram(provider: CloudProviderId, name: string, content: string): Promise<string> {
  const store = cloudStore(provider);
  const info = await withSession(store, () => store.write({ name, content }));
  return remember(provider, info);
}

/**
 * The version each document had when it was last listed. Kept apart from
 * `changeTags`: a listing says nothing about what the editor last read, so
 * letting it refresh those would let a save overwrite a change it never saw.
 * Deleting falls back on it for a document listed but never opened.
 */
const listedTags = new Map<string, string>();

/** Every diagram in the cloud, newest first, as paths. */
export async function listCloudDiagrams(provider: CloudProviderId): Promise<string[]> {
  const documents = await cloudStore(provider).list();
  for (const info of documents) listedTags.set(`${provider}:${info.id}`, info.changeTag);
  return documents.map((info) => encodeCloudPath(provider, info.id, info.name));
}

/**
 * Deletes the document `path` names, as of the version last seen of it: one
 * changed on another device since then is refused with `conflict`, so nobody
 * deletes work they were never shown.
 */
export async function deleteCloudDiagram(path: string): Promise<void> {
  const target = decodeCloudPath(path);
  if (!target) throw new CloudError("failed", "Not a cloud document.");
  const key = `${target.provider}:${target.id}`;
  const store = cloudStore(target.provider);
  try {
    await withSession(store, () => store.remove(target.id, changeTags.get(key) ?? listedTags.get(key)));
  } catch (error) {
    if (error instanceof CloudError && error.code === "conflict") {
      throw new CloudError(
        "conflict",
        `“${target.name}” was changed on another device since it was listed here, so it was not deleted.`,
      );
    }
    throw error;
  }
  changeTags.delete(key);
  listedTags.delete(key);
}
