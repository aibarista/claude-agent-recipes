/**
 * Finds fixture files that a recipe's tests never mention. A fixture counts as
 * mentioned when the test source contains its full file name (`answer.json`) or
 * its name without the extension as a quoted string (`fixture("answer")`).
 */

/** The file name without its last extension: `answer.json` -> `answer`. */
export function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/** True when the test source mentions the fixture by file name or quoted stem. */
export function isMentioned(name: string, testSource: string): boolean {
  if (testSource.includes(name)) return true;
  const stem = stemOf(name);
  return ['"', "'", "`"].some((quote) => testSource.includes(`${quote}${stem}${quote}`));
}

/** The fixture names, in order, that the test source never mentions. */
export function unusedFixtures(names: readonly string[], testSource: string): string[] {
  return names.filter((name) => !isMentioned(name, testSource));
}
