import { fileURLToPath, pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import { isMain } from "./is-main.js";

describe("isMain", () => {
  it("is true for the file that was run", () => {
    expect(isMain(import.meta.url, fileURLToPath(import.meta.url))).toBe(true);
  });

  it("is false for an imported file", () => {
    // Under Vitest, process.argv[1] is the Vitest binary, not this test file.
    expect(isMain(import.meta.url)).toBe(false);
    expect(isMain(import.meta.url, "/srv/recipes/001-first-message/index.ts")).toBe(false);
  });

  it("matches a path with a space, where the hand-built URL does not", () => {
    const path = "/home/me/my recipes/001-first-message/index.ts";
    const url = "file:///home/me/my%20recipes/001-first-message/index.ts";

    expect(isMain(url, path)).toBe(true);
    expect(`file://${path}`).not.toBe(url);
  });

  it("matches a path with a non-ASCII character", () => {
    const path = "/home/me/café/001-first-message/index.ts";
    const url = "file:///home/me/caf%C3%A9/001-first-message/index.ts";

    expect(isMain(url, path)).toBe(true);
    expect(`file://${path}`).not.toBe(url);
  });

  it("resolves a relative script path against the working directory", () => {
    const relative = "recipes/001-first-message/index.ts";
    const url = new URL(relative, pathToFileURL(`${process.cwd()}/`)).href;

    expect(isMain(url, relative)).toBe(true);
  });

  it("is false when process.argv[1] is missing", () => {
    expect(isMain(import.meta.url, undefined)).toBe(false);
    expect(isMain(import.meta.url, "")).toBe(false);
  });
});
