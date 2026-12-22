import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * True when the module whose `import.meta.url` you pass is the file Node was started with.
 *
 * `import.meta.url` is a URL, so a space in the path is `%20` and a non-ASCII character is
 * percent-encoded too. Building a `file://` string from `process.argv[1]` by hand keeps the raw
 * characters, the two never match, and the run block silently does nothing. This turns the
 * script path into a URL the same way Node does before comparing.
 *
 * ```ts
 * if (isMain(import.meta.url)) {
 *   console.log(await ask(createClient(), "Hello"));
 * }
 * ```
 *
 * @param importMetaUrl `import.meta.url` of the calling module.
 * @param scriptPath The path Node was started with. Defaults to `process.argv[1]`.
 */
export function isMain(
  importMetaUrl: string,
  scriptPath: string | undefined = process.argv[1],
): boolean {
  if (!scriptPath) return false;
  return pathToFileURL(resolve(scriptPath)).href === importMetaUrl;
}
