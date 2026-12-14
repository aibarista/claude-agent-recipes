import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { Chat } from "./index.js";

const turn1 = loadFixture(new URL("./fixtures/turn-1.json", import.meta.url));
const turn2 = loadFixture(new URL("./fixtures/turn-2.json", import.meta.url));

const first = "My name is Ada and I'm learning TypeScript.";
const second = "What's my name, and what am I learning?";

describe("003 multi-turn chat", () => {
  it("sends only the new message on the first turn and returns the answer", async () => {
    const client = fakeClient([turn1]);
    const chat = new Chat(client);
    expect(await chat.send(first)).toMatch(/^Nice to meet you, Ada!/);
    expect(client.requests[0]?.messages).toEqual([{ role: "user", content: first }]);
    expect(client.requests[0]?.system).toBeUndefined();
  });

  it("sends the full history on the second turn", async () => {
    const client = fakeClient([turn1, turn2]);
    const chat = new Chat(client);
    await chat.send(first);
    const answer = await chat.send(second);

    expect(answer).toBe("Your name is Ada, and you're learning TypeScript.");
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: first },
      { role: "assistant", content: turn1.content },
      { role: "user", content: second },
    ]);
    // Each request got its own array: the first one was not changed by the second turn.
    expect(client.requests[0]?.messages).toHaveLength(1);
  });

  it("sends the system prompt on every turn, outside the messages", async () => {
    const client = fakeClient([turn1, turn2]);
    const chat = new Chat(client, { system: "Be brief." });
    await chat.send(first);
    await chat.send(second);
    expect(client.requests.map((r) => r.system)).toEqual(["Be brief.", "Be brief."]);
    expect(chat.history.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });

  it("leaves the history unchanged when a request fails", async () => {
    const client = fakeClient([turn1]);
    const chat = new Chat(client);
    await chat.send(first);
    await expect(chat.send(second)).rejects.toThrow(/no saved response/);
    expect(chat.history).toHaveLength(2);
  });
});
