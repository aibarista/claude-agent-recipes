import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askAs, systemPromptFor } from "./index.js";

const pirate = loadFixture(new URL("./fixtures/pirate.json", import.meta.url));
const botanist = loadFixture(new URL("./fixtures/botanist.json", import.meta.url));

const question = "How should I water a cactus?";

describe("002 system prompt", () => {
  it("sends the role as the system prompt, outside the messages", async () => {
    const client = fakeClient([pirate]);
    await askAs(client, "a pirate captain", question);
    const request = client.requests[0];
    expect(request?.system).toBe(systemPromptFor("a pirate captain"));
    expect(request?.system).toContain("a pirate captain");
    expect(request?.messages).toEqual([{ role: "user", content: question }]);
  });

  it("returns the text of the answer", async () => {
    const client = fakeClient([pirate]);
    expect(await askAs(client, "a pirate captain", question)).toMatch(/^Arr, go easy/);
  });

  it("sends the same question with a different system prompt per role", async () => {
    const client = fakeClient([pirate, botanist]);
    await askAs(client, "a pirate captain", question);
    const answer = await askAs(client, "a botanist writing for beginners", question);
    expect(client.requests.map((r) => r.system)).toEqual([
      systemPromptFor("a pirate captain"),
      systemPromptFor("a botanist writing for beginners"),
    ]);
    expect(client.requests[0]?.messages).toEqual(client.requests[1]?.messages);
    expect(answer).toContain("completely dry");
  });
});
