import { describe, expect, it } from "vitest";

import { toolUseBlocks } from "./client.js";
import { loadFixture } from "./fake-client.js";

const twoCalls = loadFixture(
  new URL("../recipes/008-several-tools/fixtures/two-calls.json", import.meta.url),
);
const textOnly = loadFixture(
  new URL("../recipes/001-first-message/fixtures/response.json", import.meta.url),
);

describe("toolUseBlocks", () => {
  it("returns every tool_use block in order", () => {
    const blocks = toolUseBlocks(twoCalls);
    expect(blocks.map((block) => block.name)).toEqual(["get_weather", "convert_currency"]);
    expect(blocks[0]?.id).toBe("toolu_fixture_008_4");
    expect(blocks[1]?.input).toEqual({ amount: 100, from: "USD", to: "JPY" });
  });

  it("skips text blocks", () => {
    const mixed = {
      ...twoCalls,
      content: [{ type: "text", text: "Let me check.", citations: null }, ...twoCalls.content],
    } as typeof twoCalls;
    const blocks = toolUseBlocks(mixed);
    expect(blocks).toHaveLength(2);
    expect(blocks.every((block) => block.type === "tool_use")).toBe(true);
  });

  it("returns an empty array when there are no tool calls", () => {
    expect(toolUseBlocks(textOnly)).toEqual([]);
  });
});
