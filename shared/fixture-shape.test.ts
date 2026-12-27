import { describe, expect, it } from "vitest";

import {
  duplicateIds,
  isMessageFixture,
  messageProblems,
  recipeNumberOf,
  toolUseIds,
} from "./fixture-shape.js";

const FILE = "recipes/006-weather-tool/fixtures/sample.json";

/** A valid fixture for recipe 006; each test breaks one field. */
function sample(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "msg_fixture_006_9",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5-5",
    content: [{ type: "text", text: "Hi." }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 2 },
    ...overrides,
  };
}

const toolUse = {
  type: "tool_use",
  id: "toolu_fixture_006_1",
  name: "get_weather",
  input: { city: "Oslo" },
};

describe("messageProblems", () => {
  it("accepts a valid fixture", () => {
    expect(messageProblems(FILE, sample())).toEqual([]);
  });

  it("names the file and the field", () => {
    expect(messageProblems(FILE, sample({ role: "user" }))).toEqual([
      `${FILE}: role should be "assistant"`,
    ]);
  });

  it("checks the id format and the recipe number", () => {
    expect(messageProblems(FILE, sample({ id: "msg_123" }))[0]).toContain(
      `${FILE}: id should look`,
    );
    expect(messageProblems(FILE, sample({ id: "msg_fixture_007_1" }))).toEqual([
      `${FILE}: id msg_fixture_007_1 should use the recipe number 006`,
    ]);
  });

  it("checks model, content and stop_reason", () => {
    const problems = messageProblems(
      FILE,
      sample({ model: "", content: [{ type: "text" }], stop_reason: "done" }),
    );
    expect(problems).toEqual([
      `${FILE}: model should be a non-empty string`,
      `${FILE}: content[0].text should be a string`,
      expect.stringContaining(`${FILE}: stop_reason should be one of`),
    ]);
    expect(messageProblems(FILE, sample({ content: [] }))).toEqual([
      `${FILE}: content should not be empty`,
    ]);
  });

  it("checks stop_sequence against stop_reason", () => {
    const withoutStopSequence = sample();
    delete withoutStopSequence.stop_sequence;
    expect(messageProblems(FILE, withoutStopSequence)[0]).toContain(`${FILE}: stop_sequence`);
    expect(messageProblems(FILE, sample({ stop_sequence: "END" }))[0]).toContain(
      `${FILE}: stop_sequence should be null`,
    );
    expect(messageProblems(FILE, sample({ stop_reason: "stop_sequence" }))[0]).toContain(
      `${FILE}: stop_sequence should be the matched string`,
    );
    expect(
      messageProblems(FILE, sample({ stop_reason: "stop_sequence", stop_sequence: "END" })),
    ).toEqual([]);
  });

  it("wants stop_reason tool_use when a tool_use block is complete", () => {
    expect(messageProblems(FILE, sample({ content: [toolUse] }))).toEqual([
      `${FILE}: stop_reason should be "tool_use" when content has a complete tool_use block`,
    ]);
    expect(messageProblems(FILE, sample({ content: [toolUse], stop_reason: "tool_use" }))).toEqual(
      [],
    );
    // Cut short by max_tokens: the block is incomplete, so max_tokens is right.
    expect(
      messageProblems(FILE, sample({ content: [toolUse], stop_reason: "max_tokens" })),
    ).toEqual([]);
  });

  it("checks the tool_use block fields", () => {
    const broken = { type: "tool_use", id: "", name: "get_weather", input: "Oslo" };
    expect(messageProblems(FILE, sample({ content: [broken], stop_reason: "tool_use" }))).toEqual([
      `${FILE}: content[0].id should be a non-empty string`,
      `${FILE}: content[0].input should be an object`,
    ]);
  });

  it("checks the tool_use id format and the recipe number", () => {
    const withId = (id: string) =>
      sample({ content: [{ ...toolUse, id }], stop_reason: "tool_use" });
    expect(messageProblems(FILE, withId("toolu_fixture_006_2"))).toEqual([]);
    expect(messageProblems(FILE, withId("toolu_01AbC"))).toEqual([
      `${FILE}: content[0].id should look like toolu_fixture_<NNN>_<n>, got "toolu_01AbC"`,
    ]);
    expect(messageProblems(FILE, withId("toolu_fixture_006_0"))[0]).toContain(
      `${FILE}: content[0].id should look`,
    );
    expect(messageProblems(FILE, withId("toolu_fixture_007_1"))).toEqual([
      `${FILE}: content[0].id toolu_fixture_007_1 should use the recipe number 006`,
    ]);
  });

  it("checks the token counts in usage", () => {
    expect(messageProblems(FILE, sample({ usage: { input_tokens: 10 } }))).toEqual([
      `${FILE}: usage.output_tokens should be a whole number >= 0`,
    ]);
    const cache = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: -5 };
    expect(messageProblems(FILE, sample({ usage: cache }))).toEqual([
      `${FILE}: usage.cache_read_input_tokens should be null or a whole number >= 0`,
    ]);
    const nulls = { ...cache, cache_read_input_tokens: null, cache_creation_input_tokens: null };
    expect(messageProblems(FILE, sample({ usage: nulls }))).toEqual([]);
  });
});

describe("isMessageFixture", () => {
  it("is true only for an object with type message", () => {
    expect(isMessageFixture(sample())).toBe(true);
    expect(isMessageFixture([{ id: "c1", text: "chunk" }])).toBe(false);
    expect(isMessageFixture({ type: "error", error: { type: "overloaded_error" } })).toBe(false);
    expect(isMessageFixture(null)).toBe(false);
  });
});

describe("recipeNumberOf", () => {
  it("reads the number from the recipe folder", () => {
    expect(recipeNumberOf("recipes/014-keyword-retrieval/fixtures/answer.json")).toBe("014");
    expect(recipeNumberOf("shared/sample.json")).toBeUndefined();
  });
});

describe("duplicateIds", () => {
  it("lists ids used by more than one file", () => {
    const ids = new Map([
      ["a.json", "msg_fixture_001_1"],
      ["b.json", "msg_fixture_001_1"],
      ["c.json", "msg_fixture_001_2"],
    ]);
    expect(duplicateIds(ids)).toEqual(["msg_fixture_001_1 is used by a.json, b.json"]);
  });

  it("lists tool_use ids shared across files or repeated in one file", () => {
    const ids = new Map([
      ["a.json", ["toolu_fixture_001_1", "toolu_fixture_001_2"]],
      ["b.json", ["toolu_fixture_001_2"]],
      ["c.json", ["toolu_fixture_001_3", "toolu_fixture_001_3"]],
      ["d.json", []],
    ]);
    expect(duplicateIds(ids)).toEqual([
      "toolu_fixture_001_2 is used by a.json, b.json",
      "toolu_fixture_001_3 is used by c.json",
    ]);
  });
});

describe("toolUseIds", () => {
  it("returns the tool_use ids in order and skips other blocks", () => {
    const second = { ...toolUse, id: "toolu_fixture_006_2" };
    const json = sample({ content: [{ type: "text", text: "Checking." }, toolUse, second] });
    expect(toolUseIds(json)).toEqual(["toolu_fixture_006_1", "toolu_fixture_006_2"]);
    expect(toolUseIds(sample())).toEqual([]);
  });
});
