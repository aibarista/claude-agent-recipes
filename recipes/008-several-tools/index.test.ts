import { describe, expect, it, vi } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  askWithTools,
  convertCurrency,
  getTime,
  getWeather,
  MAX_ROUNDS,
  TOOLS,
  type LocalTool,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const timeCall = fixture("time-call");
const weatherCall = fixture("weather-call");
const currencyCall = fixture("currency-call");
const twoCalls = fixture("two-calls");
const final = fixture("final");

const question = "What is the weather in Tokyo, and how much is 100 USD in JPY?";

/** The real definitions with spies as local functions, to see which one runs. */
const spyTools = () =>
  TOOLS.map(({ definition }) => ({
    definition,
    run: vi.fn<LocalTool["run"]>(() => `${definition.name} ran`),
  }));

describe("008 several tools", () => {
  it("offers all three tools on every request and returns the final text", async () => {
    const client = fakeClient([twoCalls, final]);
    const answer = await askWithTools(client, question);

    expect(answer).toBe("It is 18°C and cloudy in Tokyo, and 100 USD is 15,000 JPY.");
    expect(client.requests).toHaveLength(2);
    for (const request of client.requests) {
      expect(request.tools).toEqual(TOOLS.map(({ definition }) => definition));
      expect(request.tools).toHaveLength(3);
    }
  });

  it.each([
    ["get_time", timeCall, "toolu_fixture_008_1", { timezone: "Asia/Tokyo" }],
    ["get_weather", weatherCall, "toolu_fixture_008_2", { city: "Tokyo" }],
    [
      "convert_currency",
      currencyCall,
      "toolu_fixture_008_3",
      { amount: 100, from: "USD", to: "JPY" },
    ],
  ])("routes %s to its own function and no other", async (name, response, id, input) => {
    const tools = spyTools();
    const client = fakeClient([response, final]);
    await askWithTools(client, question, tools);

    for (const { definition, run } of tools) {
      if (definition.name === name) expect(run.mock.calls).toEqual([[input]]);
      else expect(run).not.toHaveBeenCalled();
    }
    expect(client.requests[1]?.messages[2]).toEqual({
      role: "user",
      content: [{ type: "tool_result", tool_use_id: id, content: `${name} ran` }],
    });
  });

  it("answers calls to different tools in one user turn", async () => {
    const client = fakeClient([twoCalls, final]);
    await askWithTools(client, question);

    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: twoCalls.content },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "toolu_fixture_008_4", content: "18°C, cloudy" },
          { type: "tool_result", tool_use_id: "toolu_fixture_008_5", content: "15000.00 JPY" },
        ],
      },
    ]);
  });

  it("throws when Claude names a tool that was not offered", async () => {
    const withoutTime = TOOLS.filter(({ definition }) => definition.name !== "get_time");
    const client = fakeClient([timeCall, final]);
    await expect(askWithTools(client, question, withoutTime)).rejects.toThrow(
      "Unknown tool: get_time",
    );
  });

  it("gives up after the round cap", async () => {
    // One more response than the cap, so an extra request would succeed and be noticed.
    const client = fakeClient([...Array(MAX_ROUNDS).fill(weatherCall), final]);
    await expect(askWithTools(client, question)).rejects.toThrow("no final answer");
    expect(client.requests).toHaveLength(MAX_ROUNDS);
  });
});

describe("local functions", () => {
  it("getTime formats the time in the given zone", () => {
    const now = new Date("2026-01-15T12:30:00Z");
    expect(getTime("Asia/Tokyo", now)).toBe("21:30");
    expect(getTime("Mars/Olympus", now)).toBe("Unknown time zone: Mars/Olympus.");
  });

  it("getWeather ignores case and says when it has no data", () => {
    expect(getWeather("OSLO")).toBe("3°C, light rain");
    expect(getWeather("Atlantis")).toBe("No weather data for Atlantis.");
  });

  it("convertCurrency converts through US dollars and says when it has no rate", () => {
    expect(convertCurrency(90, "EUR", "JPY")).toBe("15000.00 JPY");
    expect(convertCurrency(1, "USD", "XYZ")).toBe("No rate for USD to XYZ.");
  });
});
