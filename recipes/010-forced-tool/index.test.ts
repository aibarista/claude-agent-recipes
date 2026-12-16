import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { extractContact, SAVE_CONTACT_TOOL } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const contact = fixture("contact");
const nameOnly = fixture("name-only");
const truncated = fixture("truncated");

const text = "Could you send the pricing? Priya Raman, Fernhill Logistics, priya@fernhill.example";

describe("010 forced tool", () => {
  it("forces exactly one call to save_contact", async () => {
    const client = fakeClient([contact]);
    await extractContact(client, text);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        tools: [SAVE_CONTACT_TOOL],
        tool_choice: { type: "tool", name: "save_contact", disable_parallel_tool_use: true },
        messages: [{ role: "user", content: text }],
      },
    ]);
  });

  it("returns the tool input as the contact, with no second request", async () => {
    // A second response is ready, so an extra request would succeed and be noticed.
    const client = fakeClient([contact, contact]);

    await expect(extractContact(client, text)).resolves.toEqual({
      name: "Priya Raman",
      email: "priya@fernhill.example",
      company: "Fernhill Logistics",
    });
    expect(client.requests).toHaveLength(1);
  });

  it("returns null for details the text does not give", async () => {
    const client = fakeClient([nameOnly]);
    await expect(extractContact(client, "Call me back please. Tomas")).resolves.toEqual({
      name: "Tomas",
      email: null,
      company: null,
    });
  });

  it("throws on a cut-off call instead of returning half a contact", async () => {
    const client = fakeClient([truncated]);
    await expect(extractContact(client, text)).rejects.toThrow("raise max_tokens");
  });

  it("throws when the response has no call, for example after a refusal", async () => {
    const client = fakeClient([{ ...contact, content: [], stop_reason: "refusal" }]);
    await expect(extractContact(client, text)).rejects.toThrow("stop_reason: refusal");
  });
});

describe("SAVE_CONTACT_TOOL", () => {
  it("is strict, requires every field and allows no others", () => {
    const { properties, required, additionalProperties } = SAVE_CONTACT_TOOL.input_schema;
    expect(SAVE_CONTACT_TOOL.strict).toBe(true);
    expect(required).toEqual(Object.keys(properties as object));
    expect(additionalProperties).toBe(false);
  });
});
