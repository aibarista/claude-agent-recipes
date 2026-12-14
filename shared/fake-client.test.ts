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

  it("throws when no saved response is left", async () => {
    const client = fakeClient([]);
    await expect(
      client.messages.create({ model: "test", max_tokens: 10, messages: [] }),
    ).rejects.toThrow("no saved response left");
  });
});
