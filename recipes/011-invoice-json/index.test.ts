import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { assertInvoice, extractInvoice, parseInvoice, SYSTEM_PROMPT } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const text = "BRIGHTWATER OFFICE SUPPLY, March 3, 2026, 4 desk lamps $180.00, total $1,280.00";
const invoice = {
  vendor: "Brightwater Office Supply",
  date: "2026-03-03",
  total: 1280,
  lineItems: [
    { description: "Desk lamp", quantity: 4, amount: 180 },
    { description: "Standing desk", quantity: 2, amount: 1100 },
  ],
};

describe("011 invoice JSON", () => {
  it("sends the invoice text with the JSON shape as the system prompt", async () => {
    const client = fakeClient([fixture("invoice")]);
    await extractInvoice(client, text);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 2048,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: text }],
      },
    ]);
  });

  it("returns the invoice as a typed object", async () => {
    await expect(extractInvoice(fakeClient([fixture("invoice")]), text)).resolves.toEqual(invoice);
  });

  it("accepts JSON inside a Markdown code fence", async () => {
    await expect(extractInvoice(fakeClient([fixture("fenced")]), text)).resolves.toEqual(invoice);
  });

  it("rejects valid JSON with a field of the wrong type", async () => {
    await expect(extractInvoice(fakeClient([fixture("total-as-text")]), text)).rejects.toThrow(
      'total: expected a number, got "$1,280.00"',
    );
  });

  it("rejects a value the invoice did not give", async () => {
    await expect(extractInvoice(fakeClient([fixture("missing-date")]), text)).rejects.toThrow(
      "date: expected a YYYY-MM-DD date, got null",
    );
  });

  it("reports a cut-off answer as such, not as broken JSON", async () => {
    await expect(extractInvoice(fakeClient([fixture("truncated")]), text)).rejects.toThrow(
      "raise max_tokens",
    );
  });
});

describe("parseInvoice", () => {
  it("says so when the answer is not JSON", () => {
    expect(() => parseInvoice("I could not find an invoice.")).toThrow(
      "not JSON: I could not find an invoice.",
    );
  });
});

describe("assertInvoice", () => {
  const [lamp] = invoice.lineItems;

  it.each([
    ["an array instead of an object", [invoice], "invoice: expected an object"],
    ["null", null, "invoice: expected an object"],
    ["an empty vendor", { ...invoice, vendor: " " }, "vendor: expected text"],
    ["a date in another format", { ...invoice, date: "03/03/2026" }, "date: expected"],
    ["a day that does not exist", { ...invoice, date: "2026-02-30" }, "date: expected"],
    ["a month that does not exist", { ...invoice, date: "2026-13-01" }, "date: expected"],
    ["no line items", { ...invoice, lineItems: [] }, "lineItems: expected a non-empty array"],
    ["a line item that is text", { ...invoice, lineItems: ["Desk lamp"] }, "lineItems[0]:"],
    [
      "a bad field in a later line item",
      { ...invoice, lineItems: [lamp, { ...lamp, quantity: "4" }] },
      'lineItems[1].quantity: expected a number, got "4"',
    ],
    [
      "a missing field in a line item",
      { ...invoice, lineItems: [{ description: "Desk lamp", quantity: 4 }] },
      "lineItems[0].amount: expected a number, got undefined",
    ],
  ])("rejects %s", (_name, value, message) => {
    expect(() => assertInvoice(value)).toThrow(message);
  });

  it("accepts a correct invoice", () => {
    expect(() => assertInvoice(invoice)).not.toThrow();
  });
});
