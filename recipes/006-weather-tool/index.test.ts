import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askWithWeather, getWeather, MAX_ROUNDS, WEATHER_TOOL } from "./index.js";

const toolUse = loadFixture(new URL("./fixtures/tool-use.json", import.meta.url));
const twoCalls = loadFixture(new URL("./fixtures/two-calls.json", import.meta.url));
const final = loadFixture(new URL("./fixtures/final.json", import.meta.url));

const question = "Do I need an umbrella in Oslo right now?";

describe("006 weather tool", () => {
  it("offers the tool on every request and returns the final text", async () => {
    const client = fakeClient([toolUse, final]);
    const answer = await askWithWeather(client, question);

    expect(answer).toBe("Yes, take an umbrella: it is 3°C with light rain in Oslo right now.");
    expect(client.requests).toHaveLength(2);
    for (const request of client.requests) expect(request.tools).toEqual([WEATHER_TOOL]);
  });

  it("runs the tool and sends its result back with the matching id", async () => {
    const client = fakeClient([toolUse, final]);
    await askWithWeather(client, question);

    expect(client.requests[0]?.messages).toEqual([{ role: "user", content: question }]);
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: toolUse.content },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_fixture_006_1",
            content: "3°C, light rain",
          },
        ],
      },
    ]);
  });

  it("answers several tool calls in one user turn", async () => {
    const client = fakeClient([twoCalls, final]);
    await askWithWeather(client, "Is Oslo or Lisbon warmer?");

    expect(client.requests[1]?.messages).toHaveLength(3);
    expect(client.requests[1]?.messages[2]?.content).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_006_2", content: "3°C, light rain" },
      { type: "tool_result", tool_use_id: "toolu_fixture_006_3", content: "24°C, sunny" },
    ]);
  });

  it("makes one request when Claude does not need the tool", async () => {
    const client = fakeClient([final]);
    await askWithWeather(client, question);
    expect(client.requests).toHaveLength(1);
  });

  it("gives up after the round cap", async () => {
    // One more response than the cap, so an extra request would succeed and be noticed.
    const client = fakeClient([...Array(MAX_ROUNDS).fill(toolUse), final]);
    await expect(askWithWeather(client, question)).rejects.toThrow("no final answer");
    expect(client.requests).toHaveLength(MAX_ROUNDS);
  });

  it("says so when it has no data for a city", () => {
    expect(getWeather("Atlantis")).toBe("No weather data for Atlantis.");
  });
});
