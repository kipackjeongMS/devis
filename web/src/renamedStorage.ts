// Tasks were renamed Domains. A setting this browser saved under its old key is read from
// there once, kept under the new key, and the old key dropped.
const FORMER_KEYS: Record<string, string> = {
  "adoPrOps.domainLeftFolded": "adoPrOps.taskLeftFolded",
  "adoPrOps.domainPrFolds": "adoPrOps.taskPrFolds",
  "adoPrOps.split.domain": "adoPrOps.split.task",
};

/** localStorage.getItem, falling back to the key the setting had before the rename. Throws as getItem does. */
export function storedItem(key: string): string | null {
  const value = localStorage.getItem(key);
  const former = FORMER_KEYS[key];
  if (value !== null || !former) return value;
  const old = localStorage.getItem(former);
  if (old === null) return null;
  try {
    localStorage.setItem(key, old);
    localStorage.removeItem(former);
  } catch {
    /* read from the old key again next time */
  }
  return old;
}
