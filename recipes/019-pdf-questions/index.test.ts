import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askAboutPdf, isPdf, pdfBlock } from "./index.js";

const file = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

const memoPdf = file("memo.pdf");
const memoTxt = file("memo.txt");
const answer = loadFixture(new URL("./fixtures/answer.json", import.meta.url));

describe("019 pdf questions", () => {
  it("knows a PDF by its first bytes, not its name", () => {
    expect(isPdf(memoPdf)).toBe(true);
    expect(isPdf(memoTxt)).toBe(false);
    expect(isPdf(new Uint8Array())).toBe(false);
  });

  it("wraps the PDF as a base64 document block that decodes to the same bytes", () => {
    const block = pdfBlock(memoPdf);

    expect(block).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: memoPdf.toString("base64") },
    });
    if (block.source.type !== "base64") throw new Error("expected a base64 source");
    expect(Buffer.from(block.source.data, "base64").equals(memoPdf)).toBe(true);
  });

  it("sends the document first, then the question, in one user message", async () => {
    const client = fakeClient([answer]);
    await askAboutPdf(client, memoPdf, "When does order 4471 ship?");

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        messages: [
          {
            role: "user",
            content: [pdfBlock(memoPdf), { type: "text", text: "When does order 4471 ship?" }],
          },
        ],
      },
    ]);
  });

  it("returns the text of the answer", async () => {
    const client = fakeClient([answer]);

    await expect(askAboutPdf(client, memoPdf, "When does order 4471 ship?")).resolves.toBe(
      "Order 4471 ships on 14 March, from the Leeds warehouse.",
    );
  });

  it("rejects a file that is not a PDF before any request is made", async () => {
    const client = fakeClient([answer]);

    await expect(askAboutPdf(client, memoTxt, "When does it ship?")).rejects.toThrow("Not a PDF");
    expect(client.requests).toEqual([]);
  });
});
