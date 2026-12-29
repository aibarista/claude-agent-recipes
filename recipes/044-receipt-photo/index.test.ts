import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { checkTotal, detectMediaType, parseReceipt, PROMPT, readReceipt } from "./index.js";

const photo = readFileSync(new URL("./fixtures/receipt.jpg", import.meta.url));
const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

describe("044 receipt photo", () => {
  it("sends the photo as a base64 JPEG block before the prompt", async () => {
    const client = fakeClient([fixture("adds-up")]);
    await readReceipt(client, photo);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: photo.toString("base64"),
                },
              },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      },
    ]);
  });

  it("returns the receipt and totalMatches: true when the items add up", async () => {
    const result = await readReceipt(fakeClient([fixture("adds-up")]), photo);

    expect(result).toEqual({
      receipt: {
        store: "Corner Market",
        date: "2026-12-14",
        total: 14.27,
        items: [
          { description: "Oat milk", amount: 4.49 },
          { description: "Bananas", amount: 1.99 },
          { description: "Sourdough loaf", amount: 6.75 },
          { description: "Tax", amount: 1.04 },
        ],
      },
      itemsSum: 14.27,
      totalMatches: true,
    });
  });

  it("flags a receipt that does not add up instead of throwing", async () => {
    const result = await readReceipt(fakeClient([fixture("does-not-add-up")]), photo);

    expect(result.receipt.total).toBe(12.5);
    expect(result.itemsSum).toBe(10.72);
    expect(result.totalMatches).toBe(false);
  });

  it("allows a difference of one cent, and adds in cents so 0.1 + 0.2 equals 0.30", () => {
    const receipt = (total: number, amounts: number[]) => ({
      store: "S",
      date: "2026-01-01",
      total,
      items: amounts.map((amount) => ({ description: "x", amount })),
    });

    expect(checkTotal(receipt(0.3, [0.1, 0.2])).totalMatches).toBe(true);
    expect(checkTotal(receipt(10.01, [5, 5])).totalMatches).toBe(true);
    expect(checkTotal(receipt(10.02, [5, 5])).totalMatches).toBe(false);
  });

  it("throws an error that names the field when the answer fails the guard", async () => {
    await expect(readReceipt(fakeClient([fixture("total-as-text")]), photo)).rejects.toThrow(
      'total: expected a number, got "14.27"',
    );
    expect(() =>
      parseReceipt(
        '{"store":"S","date":"2026-01-01","total":3,"items":[{"description":"a","amount":1},{"description":"b"}]}',
      ),
    ).toThrow("items[1].amount: expected a number");
    expect(() => parseReceipt('{"store":"S","date":"14/12/2026","total":1,"items":[]}')).toThrow(
      "date: expected a YYYY-MM-DD date",
    );
    expect(() => parseReceipt("Sorry, I cannot read it.")).toThrow("not JSON");
  });

  it("rejects a file that is not a JPEG or PNG before any request", async () => {
    const client = fakeClient([fixture("adds-up")]);

    await expect(readReceipt(client, Buffer.from("not a photo"))).rejects.toThrow(
      "Unsupported image",
    );
    expect(client.requests).toEqual([]);
    expect(detectMediaType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      "image/png",
    );
  });

  it("says the answer was cut off when stop_reason is max_tokens", async () => {
    const cut = { ...fixture("adds-up"), stop_reason: "max_tokens" as const };

    await expect(readReceipt(fakeClient([cut]), photo)).rejects.toThrow("cut off");
  });
});
