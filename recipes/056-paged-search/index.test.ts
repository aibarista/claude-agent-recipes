import { describe, expect, it, vi } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { askCatalog, catalogSearch, SEARCH_TOOL, type Page, type Product } from "./index.js";

const fixture = fixtureLoader(import.meta.url);

const catalog: Product[] = [
  { id: "p1", name: "Brass desk lamp", price: 45 },
  { id: "p2", name: "Clip-on desk lamp", price: 19 },
  { id: "p3", name: "Floor lamp", price: 80 },
  { id: "p4", name: "LED desk lamp", price: 32 },
  { id: "p5", name: "Folding desk lamp", price: 25 },
  { id: "p6", name: "Desk lamp with USB port", price: 38 },
  { id: "p7", name: "Glass desk lamp", price: 60 },
];

const question = "List every desk lamp under $40.";

/** The JSON page inside the tool_result of request `index`. */
function pageSent(client: ReturnType<typeof fakeClient>, index: number): Page {
  const content = client.requests[index]?.messages.at(-1)?.content;
  const [block] = content as { type: string; content: string }[];
  return JSON.parse(block!.content) as Page;
}

describe("056 paged search", () => {
  it("offers the search tool and sends the question as the first request", async () => {
    const client = fakeClient([fixture("calls-page-1"), fixture("calls-page-2"), fixture("final")]);
    await askCatalog(client, question, catalogSearch(catalog));

    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      tools: [SEARCH_TOOL],
      messages: [{ role: "user", content: question }],
    });
    expect(SEARCH_TOOL.input_schema.required).toEqual(["query"]);
  });

  it("passes the cursor from the first page to the second tool call", async () => {
    const search = vi.fn(catalogSearch(catalog));
    const client = fakeClient([fixture("calls-page-1"), fixture("calls-page-2"), fixture("final")]);
    const result = await askCatalog(client, question, search);

    const first = pageSent(client, 1);
    expect(first.results.map((p) => p.id)).toEqual(["p1", "p2", "p4"]);
    expect(first.next_cursor).toBe("3");
    expect(search.mock.calls).toEqual([
      ["desk lamp", undefined],
      ["desk lamp", first.next_cursor],
    ]);

    const second = pageSent(client, 2);
    expect(second).toEqual({ results: [catalog[4], catalog[5], catalog[6]], next_cursor: null });
    expect(client.requests[2]?.messages.at(-1)?.content).toEqual([
      expect.objectContaining({ type: "tool_result", tool_use_id: "toolu_fixture_056_2" }),
    ]);
    expect(result).toEqual({
      answer: expect.stringContaining("Clip-on desk lamp ($19)"),
      pages: 2,
      stoppedEarly: false,
    });
  });

  it("stops at the page limit and says it stopped early", async () => {
    const search = vi.fn(catalogSearch(catalog));
    const client = fakeClient([fixture("calls-page-1"), fixture("calls-page-2"), fixture("final")]);
    const result = await askCatalog(client, question, search, 1);

    expect(result).toEqual({ answer: null, pages: 1, stoppedEarly: true });
    expect(search).toHaveBeenCalledTimes(1);
    expect(client.requests).toHaveLength(2);
  });

  it("sends an unknown cursor back as an error instead of crashing", async () => {
    const client = fakeClient([fixture("calls-bad-cursor"), fixture("final")]);
    const result = await askCatalog(client, question, catalogSearch(catalog));

    expect(client.requests[1]?.messages.at(-1)?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_056_3",
        content: "Unknown cursor: 99",
        is_error: true,
      },
    ]);
    expect(result.pages).toBe(0);
    expect(result.stoppedEarly).toBe(false);
  });

  it("returns an empty last page with a null cursor when nothing matches", () => {
    const search = catalogSearch(catalog);
    expect(search("standing desk", undefined)).toEqual({ results: [], next_cursor: null });
    expect(search("desk lamp", "3").next_cursor).toBeNull();
  });
});
