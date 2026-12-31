/**
 * Checks the names of the folders under `recipes/`: each must start with a
 * 3-digit number and a dash, and no number may be used by two folders. Two PRs
 * opened at the same time can pick the same next number; this catches it once
 * both are merged.
 */

const NAME = /^(\d{3})-[a-z0-9][a-z0-9-]*$/;

/** Folder names that do not look like `NNN-slug`, in order. */
export function badlyNamed(folders: readonly string[]): string[] {
  return folders.filter((folder) => !NAME.test(folder));
}

/**
 * Numbers used by more than one folder, each as `NNN: folder-a, folder-b`,
 * sorted by number. Folders that are not named `NNN-slug` are ignored here;
 * `badlyNamed` reports them.
 */
export function numbersUsedTwice(folders: readonly string[]): string[] {
  const byNumber = new Map<string, string[]>();
  for (const folder of folders) {
    const number = NAME.exec(folder)?.[1];
    if (number) byNumber.set(number, [...(byNumber.get(number) ?? []), folder]);
  }
  return [...byNumber]
    .filter(([, list]) => list.length > 1)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([number, list]) => `${number}: ${[...list].sort().join(", ")}`);
}
