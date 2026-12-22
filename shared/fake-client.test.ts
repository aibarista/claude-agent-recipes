import { describe, expect, it } from "vitest";

import { textOf } from "./client.js";
import { fakeClient, loadFixture } from "./fake-client.js";

const hello = loadFixture(
  new URL("../recipes/001-first-message/fixtures/response.json", import.meta.url),
);

describe("fakeClient", () => {
  it("returns saved responses in order and records requests", async () => {
    const client = fakeClient([hello]);
    const res = await client.messages.create({
      model: "test",
      max_tokens: 10,
      messages: [{ role: "user", content: "hi" }],
    });
    expect(textOf(res)).toContain("Paris");
    expect(client.requests).toHaveLength(1);
  });

  it("rejects with a saved error, then answers the next request", async () => {
    const overloaded = new Error("529 overloaded");
    const client = fakeClient([overloaded, hello]);
    const params = { model: "test", max_tokens: 10, messages: [] };

    await expect(client.messages.create(params)).rejects.toBe(overloaded);
    const res = await client.messages.create(params);

    expect(textOf(res)).toContain("Paris");
    expect(client.requests).toHaveLength(2);
  });

  it("records the request that failed", async () => {
    const client = fakeClient([new Error("boom")]);
    const params = {
      model: "test",
      max_tokens: 10,
      messages: [{ role: "user" as const, content: "hi" }],
    };

    await expect(client.messages.create(params)).rejects.toThrow("boom");

    expect(client.requests).toEqual([params]);
  });

  it("throws when no saved response is left", async () => {
    const client = fakeClient([]);
    await expect(
      client.messages.create({ model: "test", max_tokens: 10, messages: [] }),
    ).rejects.toThrow("no saved response left");
  });
});
