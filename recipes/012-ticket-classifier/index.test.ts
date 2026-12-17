import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { classifyTicket, isLabel, LABELS, parseClassification, SYSTEM_PROMPT } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const ticket = "I was charged twice for November. Please refund one of the payments.";

describe("012 ticket classifier", () => {
  it("sends the ticket in tags, with the rules as the system prompt", async () => {
    const client = fakeClient([fixture("billing")]);
    await classifyTicket(client, ticket);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: `<ticket>\n${ticket}\n</ticket>` }],
      },
    ]);
  });

  it("names every label and its rule in the prompt", () => {
    expect(Object.keys(LABELS)).toEqual(["billing", "bug", "feature", "other"]);
    for (const [label, rule] of Object.entries(LABELS)) {
      expect(SYSTEM_PROMPT).toContain(`- ${label}: ${rule}`);
    }
  });

  it("returns the label and the reason", async () => {
    await expect(classifyTicket(fakeClient([fixture("billing")]), ticket)).resolves.toEqual({
      label: "billing",
      reason: "The customer was charged twice and wants a refund.",
    });
  });

  it("accepts JSON inside a Markdown code fence", async () => {
    await expect(
      classifyTicket(fakeClient([fixture("bug")]), "The export button does nothing."),
    ).resolves.toEqual({
      label: "bug",
      reason: "The export button stopped working after an update.",
    });
  });

  it("rejects a label outside the list", async () => {
    await expect(
      classifyTicket(fakeClient([fixture("unknown-label")]), "Let me speak to a manager!"),
    ).rejects.toThrow('label: expected one of billing, bug, feature, other, got "complaint"');
  });
});

describe("parseClassification", () => {
  it.each([
    ["text that is not JSON", "This is a billing ticket.", "not JSON: This is a billing ticket."],
    ["null", "null", "label: expected one of"],
    ["a missing label", '{"reason": "Wants a refund."}', "got undefined"],
    ["two labels", '{"reason": "Both.", "label": ["bug", "billing"]}', 'got ["bug","billing"]'],
    ["a missing reason", '{"label": "bug"}', "reason: expected text, got undefined"],
    ["an empty reason", '{"label": "bug", "reason": " "}', 'reason: expected text, got " "'],
  ])("rejects %s", (_name, answer, message) => {
    expect(() => parseClassification(answer)).toThrow(message);
  });
});

describe("isLabel", () => {
  it.each(["billing", "bug", "feature", "other"])("accepts %s", (label) => {
    expect(isLabel(label)).toBe(true);
  });

  it.each(["Billing", "bug ", "toString", "", null])("rejects %j", (value) => {
    expect(isLabel(value)).toBe(false);
  });
});
