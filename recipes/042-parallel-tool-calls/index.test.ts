import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import { toolUseBlocks } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  askWithParallelTools,
  getWeather,
  MAX_TURNS,
  runCalls,
  WEATHER_TOOL,
  type AsyncTool,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const twoCities = fixture("two-cities");
const oneUnknown = fixture("one-unknown");
const final = fixture("final");

const question = "What is the weather in Oslo and Tokyo?";

/** The content of the last user message in a request: the tool results. */
const lastUserContent = (request: Anthropic.MessageCreateParamsNonStreaming) => {
  const last = request.messages.at(-1)!;
  expect(last.role).toBe("user");
  return last.content as Anthropic.ToolResultBlockParam[];
};

describe("042 parallel tool calls", () => {
  it("sends both results in one user message, ids and order matching the calls", async () => {
    const client = fakeClient([twoCities, final]);
    const answer = await askWithParallelTools(client, question);

    expect(answer).toBe("Oslo is 3°C with light rain; Tokyo is 18°C and cloudy.");
    expect(client.requests).toHaveLength(2);
    expect(client.requests[0]!.tools).toEqual([WEATHER_TOOL]);
    expect(client.requests[0]!.messages).toEqual([{ role: "user", content: question }]);

    const second = client.requests[1]!;
    expect(second.messages).toHaveLength(3);
    expect(second.messages[1]).toEqual({ role: "assistant", content: twoCities.content });
    expect(lastUserContent(second)).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_042_1", content: "3°C, light rain" },
      { type: "tool_result", tool_use_id: "toolu_fixture_042_2", content: "18°C, cloudy" },
    ]);
  });

  it("sends a failed call as is_error and still sends the other result", async () => {
    const client = fakeClient([oneUnknown, final]);
    await askWithParallelTools(client, "Weather in Atlantis and Oslo?");

    expect(lastUserContent(client.requests[1]!)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_042_3",
        content: "No weather data for Atlantis.",
        is_error: true,
      },
      { type: "tool_result", tool_use_id: "toolu_fixture_042_4", content: "3°C, light rain" },
    ]);
  });

  it("starts every call before waiting on any of them", async () => {
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: AsyncTool = async (input) => {
      started.push((input as { city: string }).city);
      await gate;
      return "ok";
    };

    const pending = runCalls(toolUseBlocks(twoCities), { get_weather: slow });
    await Promise.resolve();
    expect(started).toEqual(["Oslo", "Tokyo"]);
    release();
    expect(await pending).toHaveLength(2);
  });

  it("keeps the order of the calls even when the later call finishes first", async () => {
    const tool = vi.fn<AsyncTool>(async (input) => {
      const { city } = input as { city: string };
      if (city === "Oslo") await new Promise((resolve) => setTimeout(resolve, 10));
      return city;
    });
    const results = await runCalls(toolUseBlocks(twoCities), { get_weather: tool });

    expect(results.map((r) => [r.tool_use_id, r.content])).toEqual([
      ["toolu_fixture_042_1", "Oslo"],
      ["toolu_fixture_042_2", "Tokyo"],
    ]);
  });

  it("answers a tool name that was not offered with an error result", async () => {
    const results = await runCalls(toolUseBlocks(twoCities), {});
    expect(results.every((r) => r.is_error === true)).toBe(true);
    expect(results[0]!.content).toBe("Unknown tool: get_weather");
  });

  it("throws a clear error at the turn cap", async () => {
    const client = fakeClient(Array.from({ length: MAX_TURNS }, () => twoCities));
    await expect(askWithParallelTools(client, question)).rejects.toThrow(
      `no final answer after ${MAX_TURNS} turns`,
    );
    expect(client.requests).toHaveLength(MAX_TURNS);
  });

  it("rejects a city with no data", async () => {
    await expect(getWeather({ city: "Atlantis" })).rejects.toThrow("No weather data for Atlantis.");
    expect(await getWeather({ city: "TOKYO" })).toBe("18°C, cloudy");
  });
});
