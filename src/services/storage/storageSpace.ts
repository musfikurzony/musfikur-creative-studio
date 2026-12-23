export interface StorageSpace {
  used: number;
  available: number;
}

/** The browser's own estimate. Undefined where it does not provide one. */
export async function getStorageSpace(): Promise<StorageSpace | undefined> {
  try {
    const { usage, quota } = (await navigator.storage?.estimate?.()) ?? {};
    return usage === undefined || quota === undefined ? undefined : { used: usage, available: Math.max(0, quota - usage) };
  } catch {
    return undefined;
  }
}

/** Asks the browser not to clear our data when the disk fills up. It may say no, and that is fine. */
export async function requestPersistence(): Promise<void> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported.
  }
}
