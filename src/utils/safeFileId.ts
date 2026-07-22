const SAFE_FILE_ID = /^[a-z0-9_-]+$/i;

/** Ensures an app-managed filename cannot escape its intended directory. */
export function assertSafeFileId(id: string): string {
  if (!SAFE_FILE_ID.test(id)) {
    throw new Error("Template IDs may contain only letters, numbers, underscores, and hyphens");
  }
  return id;
}
