import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { ask } from "./index.js";

const response = loadFixture(new URL("./fixtures/response.json", import.meta.url));

describe("001 first message", () => {
  it("sends the question as a single user message", async () => {
    const client = fakeClient([response]);
    await ask(client, "What is the capital of France?");
    expect(client.requests[0]?.messages).toEqual([
      { role: "user", content: "What is the capital of France?" },
    ]);
  });

  it("returns the text of the answer", async () => {
    const client = fakeClient([response]);
    expect(await ask(client, "What is the capital of France?")).toBe(
      "The capital of France is Paris.",
    );
  });
});
