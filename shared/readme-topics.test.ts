import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { byTopicLines, folderOf, listedTwice, topicLinks } from "./readme-topics.js";

const recipesDir = new URL("../recipes/", import.meta.url);
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** Every recipe folder, like `001-first-message`, in order. */
function recipeFolders(): string[] {
  return readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

describe("README By topic list", () => {
  const folders = recipeFolders();
  const links = topicLinks(readme);
  const linked = links.map(({ href }) => folderOf(href)).filter((f) => f !== undefined);

  it("finds the By topic list and its links", () => {
    expect(links.length).toBeGreaterThan(0);
  });

  it("lists every recipe folder", () => {
    const missing = folders.filter((folder) => !linked.includes(folder));
    expect(missing, "recipe folders missing from the By topic list").toEqual([]);
  });

  it("lists each recipe under one topic only", () => {
    expect(listedTwice(links), "recipes listed more than once in By topic").toEqual([]);
  });

  it("links only to folders that exist", () => {
    const unknown = linked.filter((folder) => !folders.includes(folder));
    expect(unknown, "By topic links that point to no recipe folder").toEqual([]);
  });

  it("uses the relative form ./recipes/NNN-slug/ for every link", () => {
    const wrong = links.filter(({ href }) => folderOf(href) === undefined).map(({ href }) => href);
    expect(wrong, "By topic links not in the form ./recipes/NNN-slug/").toEqual([]);
  });
});

const sample = [
  "## Recipes",
  "",
  "See [the table](./recipes/999-not-a-topic/).",
  "",
  "### By topic",
  "",
  "Each recipe is listed once.",
  "",
  "- **Basics:** [001 First](./recipes/001-first/),",
  "  [002 Second](./recipes/002-second/)",
  "- **Tool use:** [006 Weather](./recipes/006-weather/), [007 Calc](./recipes/007-calc/)",
  "",
  "## How tests work",
  "",
  "[020 Retry](./recipes/020-retry/)",
].join("\n");

describe("byTopicLines", () => {
  it("returns the lines between the heading and the next heading", () => {
    const lines = byTopicLines(sample);
    expect(lines[0]).toBe("");
    expect(lines).toContain("  [002 Second](./recipes/002-second/)");
    expect(lines.some((line) => line.includes("020-retry"))).toBe(false);
  });

  it("returns nothing when there is no By topic heading", () => {
    expect(byTopicLines("# Title\n\n- **Basics:** [x](./recipes/001-x/)")).toEqual([]);
  });
});

describe("topicLinks", () => {
  it("reads each link with its topic, including wrapped lines", () => {
    expect(topicLinks(sample)).toEqual([
      { topic: "Basics", href: "./recipes/001-first/" },
      { topic: "Basics", href: "./recipes/002-second/" },
      { topic: "Tool use", href: "./recipes/006-weather/" },
      { topic: "Tool use", href: "./recipes/007-calc/" },
    ]);
  });

  it("ignores links outside a topic bullet", () => {
    const markdown =
      "### By topic\n\nIntro [x](./recipes/001-x/)\n- **RAG:** [y](./recipes/002-y/)";
    expect(topicLinks(markdown)).toEqual([{ topic: "RAG", href: "./recipes/002-y/" }]);
  });

  it("keeps links that are not in the relative form so a test can flag them", () => {
    const markdown = "### By topic\n- **Evals:** [a](recipes/018-a), [b](./recipes/019-b)";
    expect(topicLinks(markdown).map(({ href }) => href)).toEqual([
      "recipes/018-a",
      "./recipes/019-b",
    ]);
  });
});

describe("folderOf", () => {
  it("reads the folder from a relative recipe link", () => {
    expect(folderOf("./recipes/033-json-retry/")).toBe("033-json-retry");
  });

  it("rejects other forms", () => {
    expect(folderOf("./recipes/033-json-retry")).toBeUndefined();
    expect(folderOf("recipes/033-json-retry/")).toBeUndefined();
    expect(folderOf("/recipes/033-json-retry/")).toBeUndefined();
    expect(folderOf("./recipes/33-json-retry/")).toBeUndefined();
    expect(folderOf("./recipes/033-json-retry/README.md")).toBeUndefined();
  });
});

describe("listedTwice", () => {
  it("names each folder listed more than once with its topics", () => {
    const links = [
      { topic: "Basics", href: "./recipes/001-first/" },
      { topic: "Agents", href: "./recipes/016-agent/" },
      { topic: "Tool use", href: "./recipes/016-agent/" },
      { topic: "Basics", href: "./recipes/001-first/" },
    ];
    expect(listedTwice(links)).toEqual([
      "001-first (Basics, Basics)",
      "016-agent (Agents, Tool use)",
    ]);
  });

  it("returns nothing when every folder appears once", () => {
    expect(listedTwice(topicLinks(sample))).toEqual([]);
  });
});
