import { describe, expect, it } from "vitest";

import { toolResult, toolUseBlocks } from "./client.js";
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

describe("toolResult", () => {
  const call = toolUseBlocks(twoCalls)[0]!;

  it("answers the tool_use block it is given", () => {
    expect(toolResult(call, "18°C and sunny")).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_fixture_008_4",
      content: "18°C and sunny",
    });
  });

  it("sets is_error when asked", () => {
    const block = toolResult(call, "City not found", { isError: true });
    expect(block.is_error).toBe(true);
    expect(block.tool_use_id).toBe(call.id);
    expect(block.content).toBe("City not found");
  });

  it("leaves is_error out when the result is not an error", () => {
    expect(toolResult(call, "ok")).not.toHaveProperty("is_error");
    expect(toolResult(call, "ok", { isError: false })).not.toHaveProperty("is_error");
  });

  it("accepts content blocks as well as a string", () => {
    const content = [{ type: "text" as const, text: "18°C" }];
    expect(toolResult(call, content).content).toEqual(content);
  });
});
