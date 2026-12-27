import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { csvToRows, extractTable, parseCsv, pdfBlock } from "./index.js";

const file = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}`, import.meta.url));

const stockPdf = file("stock.pdf");
const stockTxt = file("stock.txt");
const table = fixture("table.json");
const fenced = fixture("fenced.json");
const badRow = fixture("bad-row.json");

const expected = [
  { Site: "Leeds, UK", Item: "Pallet jack", Units: "12" },
  { Site: "York", Item: "Shrink wrap", Units: "340" },
  { Site: "Hull", Item: "Tape gun", Units: "58" },
];

describe("039 pdf table csv", () => {
  it("sends the PDF as a base64 document block, then the instruction", async () => {
    const client = fakeClient([table]);
    await extractTable(client, stockPdf, "Warehouse stock");

    expect(client.requests).toHaveLength(1);
    const request = client.requests[0]!;
    expect(request.model).toBe(MODEL);
    const [message] = request.messages;
    expect(message?.role).toBe("user");
    if (!Array.isArray(message?.content)) throw new Error("expected content blocks");
    const [document, instruction] = message.content;
    expect(document).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: stockPdf.toString("base64") },
    });
    expect(instruction).toMatchObject({ type: "text" });
    expect(instruction?.type === "text" && instruction.text).toContain('"Warehouse stock"');
    expect(instruction?.type === "text" && instruction.text).toContain("as CSV");
  });

  it("returns rows keyed by the header, keeping a quoted comma in one field", async () => {
    await expect(extractTable(fakeClient([table]), stockPdf, "Warehouse stock")).resolves.toEqual(
      expected,
    );
  });

  it("accepts CSV wrapped in a code fence", async () => {
    await expect(extractTable(fakeClient([fenced]), stockPdf, "Warehouse stock")).resolves.toEqual(
      expected,
    );
  });

  it("names the row with the wrong number of columns", async () => {
    await expect(extractTable(fakeClient([badRow]), stockPdf, "Warehouse stock")).rejects.toThrow(
      "Bad CSV: row 1 has 4 columns, the header has 3",
    );
  });

  it("rejects a file that is not a PDF before any request is made", async () => {
    const client = fakeClient([table]);

    await expect(extractTable(client, stockTxt, "Warehouse stock")).rejects.toThrow("Not a PDF");
    expect(client.requests).toEqual([]);
    expect(() => pdfBlock(new Uint8Array())).toThrow("Not a PDF");
  });

  it("parses doubled quotes, CRLF line ends and blank lines", () => {
    expect(parseCsv('a,b\r\n"say ""hi""",2\r\n\r\n')).toEqual([
      ["a", "b"],
      ['say "hi"', "2"],
    ]);
  });

  it("throws on an unclosed quote and on empty CSV", () => {
    expect(() => csvToRows('a,b\n"x,1')).toThrow("never closed");
    expect(() => csvToRows("")).toThrow("no header row");
    expect(csvToRows("a,b\n")).toEqual([]);
  });
});
