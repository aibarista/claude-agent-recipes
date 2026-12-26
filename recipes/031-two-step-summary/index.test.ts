import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  REDUCE_SYSTEM,
  SECTION_SYSTEM,
  splitSections,
  SUMMARY_SYSTEM,
  summarizeDocument,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const sectionFixtures = ["section-1", "section-2", "section-3"].map(fixture);
const final = fixture("final");
const short = fixture("short");
const report = readFileSync(new URL("./fixtures/report.txt", import.meta.url), "utf8");

const MAX = 450;
const textOfFixture = (name: string) => {
  const block = fixture(name).content[0];
  return block?.type === "text" ? block.text : "";
};
const contentOf = (request: { messages: { content: unknown }[] } | undefined) =>
  String(request?.messages[0]?.content);

describe("031 summarize a long document in two steps", () => {
  it("splits at paragraphs and keeps every section within the limit", () => {
    const sections = splitSections(report, MAX);

    expect(sections).toHaveLength(3);
    expect(sections.every((section) => section.length <= MAX)).toBe(true);
    expect(sections[0]?.startsWith("Northwind Coffee: third quarter report, 2026")).toBe(true);
    expect(sections[1]?.startsWith("Costs rose faster than revenue.")).toBe(true);
    expect(sections[2]?.startsWith("Staff turnover")).toBe(true);
    // Nothing is lost or reordered: the sections hold every word of the report.
    expect(sections.join(" ").split(/\s+/)).toEqual(report.trim().split(/\s+/));
  });

  it("cuts a paragraph longer than a section at a space", () => {
    const sections = splitSections("one two three four five six", 10);
    expect(sections).toEqual(["one two", "three four", "five six"]);
    expect(() => splitSections(report, 0)).toThrow(RangeError);
  });

  it("sends one request per section, in order, then one reduce request", async () => {
    const client = fakeClient([...sectionFixtures, final]);
    const result = await summarizeDocument(client, report, { maxChars: MAX });
    const sections = splitSections(report, MAX);

    expect(client.requests).toHaveLength(4);
    sections.forEach((section, i) => {
      expect(client.requests[i]).toEqual({
        model: MODEL,
        max_tokens: 1024,
        system: SECTION_SYSTEM,
        messages: [
          {
            role: "user",
            content: `<section number="${i + 1}" of="3">\n${section}\n</section>`,
          },
        ],
      });
    });
    expect(client.requests[3]?.system).toBe(REDUCE_SYSTEM);
    expect(result.requests).toBe(4);
    expect(result.text).toBe(textOfFixture("final"));
  });

  it("puts every section summary, in order, in the last request", async () => {
    const client = fakeClient([...sectionFixtures, final]);
    const result = await summarizeDocument(client, report, { maxChars: MAX });
    const summaries = ["section-1", "section-2", "section-3"].map(textOfFixture);

    expect(result.sectionSummaries).toEqual(summaries);
    expect(contentOf(client.requests[3])).toBe(
      "<summaries>\n" +
        summaries.map((s, i) => `<summary section="${i + 1}">\n${s}\n</summary>`).join("\n") +
        "\n</summaries>",
    );
  });

  it("makes only one request when the document fits in one section", async () => {
    const client = fakeClient([short]);
    const text = "Two new Denver cafés opened in July, two weeks late.";
    const result = await summarizeDocument(client, text);

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.system).toBe(SUMMARY_SYSTEM);
    expect(contentOf(client.requests[0])).toBe(text);
    expect(result).toEqual({
      text: textOfFixture("short"),
      sectionSummaries: [],
      requests: 1,
    });
  });

  it("rejects a document with no text before any request", async () => {
    const client = fakeClient([short]);
    await expect(summarizeDocument(client, "  \n\n  ")).rejects.toThrow(RangeError);
    expect(client.requests).toEqual([]);
  });
});
