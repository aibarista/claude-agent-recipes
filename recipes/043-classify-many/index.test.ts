import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  buildPrompt,
  classifyMany,
  LABELS,
  parseLabels,
  SYSTEM_PROMPT,
  type Item,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const items: Item[] = [
  { id: "r1", text: "Arrived fast and works perfectly." },
  { id: "r2", text: "Broke after two days. Never again." },
  { id: "r3", text: "Great sound, but the battery barely lasts an hour." },
];
const ids = items.map((item) => item.id);

describe("043 classify many", () => {
  it("sends every text with its id in one request", async () => {
    const client = fakeClient([fixture("three-reviews")]);
    await classifyMany(client, items);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: buildPrompt(items) }],
      },
    ]);
    const prompt = buildPrompt(items);
    for (const { id, text } of items) {
      expect(prompt).toContain(`<text id="${id}">\n${text}\n</text>`);
    }
  });

  it("names every label in the prompt", () => {
    expect(SYSTEM_PROMPT).toContain(LABELS.join(", "));
  });

  it("maps each id to its label, in the order of the request", async () => {
    // The fixture answers r3 before r2, inside a code fence.
    await expect(classifyMany(fakeClient([fixture("three-reviews")]), items)).resolves.toEqual([
      { id: "r1", label: "positive" },
      { id: "r2", label: "negative" },
      { id: "r3", label: "mixed" },
    ]);
  });

  it("throws and names an id that is missing from the answer", async () => {
    await expect(classifyMany(fakeClient([fixture("missing-id")]), items)).rejects.toThrow(
      'id "r3": missing from the answer',
    );
  });

  it("throws when the answer is cut off at max_tokens", async () => {
    await expect(classifyMany(fakeClient([fixture("cut-off")]), items)).rejects.toThrow(
      "classifyMany: the answer hit max_tokens with 3 texts",
    );
  });

  it("returns [] for an empty list without a request", async () => {
    const client = fakeClient([]);
    await expect(classifyMany(client, [])).resolves.toEqual([]);
    expect(client.requests).toEqual([]);
  });

  it("rejects the same id on two texts before sending", async () => {
    const client = fakeClient([]);
    const twice = [...items, { id: "r1", text: "Fine." }];
    await expect(classifyMany(client, twice)).rejects.toThrow('id "r1": used for more than one');
    expect(client.requests).toEqual([]);
  });
});

describe("parseLabels", () => {
  const r1 = '{"id": "r1", "label": "positive"}';
  const r2 = '{"id": "r2", "label": "negative"}';
  const r3 = '{"id": "r3", "label": "mixed"}';

  it.each([
    ["a repeated id", `[${r1}, ${r2}, ${r3}, ${r2}]`, 'id "r2": appears more than once'],
    ["an unknown id", `[${r1}, ${r2}, ${r3}, {"id": "r9", "label": "mixed"}]`, 'id "r9": not in'],
    ["a missing id field", `[${r1}, {"label": "mixed"}]`, "id undefined: not in the request"],
    [
      "a label outside the list",
      `[${r1}, {"id": "r2", "label": "angry"}, ${r3}]`,
      'id "r2": label must be one of positive, negative, mixed, got "angry"',
    ],
    ["text that is not JSON", "All positive!", "not JSON: All positive!"],
    ["an object instead of an array", r1, "expected a JSON array"],
  ])("rejects %s", (_name, answer, message) => {
    expect(() => parseLabels(answer, ids)).toThrow(message);
  });
});
