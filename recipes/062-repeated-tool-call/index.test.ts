import { describe, expect, it, vi } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { callKey, runWithRepeatGuard, SYSTEM, TOOLS, type ToolHandler } from "./index.js";

const fixture = fixtureLoader(import.meta.url);

const question = "How do I export my invoices as CSV?";
const searchResult = "1. Billing exports: Open Billing, choose Invoices, then click Download.";

function setup() {
  const search = vi.fn<ToolHandler>(() => searchResult);
  return { search, handlers: { search_docs: search } };
}

/** The content of the last message in request `index` (the tool results it carries). */
function lastContent(client: ReturnType<typeof fakeClient>, index: number) {
  return client.requests[index]?.messages.at(-1)?.content;
}

describe("062 repeated tool call", () => {
  it("sends the question with the tool and returns the answer", async () => {
    const { search, handlers } = setup();
    const client = fakeClient([fixture("final-answer")]);
    const result = await runWithRepeatGuard(client, question, handlers);

    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages: [{ role: "user", content: question }],
    });
    expect(search).not.toHaveBeenCalled();
    expect(result).toEqual({
      answer: "Open Billing, choose Invoices, then click Download and pick CSV.",
      stoppedOn: null,
    });
  });

  it("answers the first repeat with an error that says what the call returned", async () => {
    const { search, handlers } = setup();
    const client = fakeClient([
      fixture("calls-search"),
      fixture("calls-search-again"),
      fixture("final-answer"),
    ]);
    const result = await runWithRepeatGuard(client, question, handlers);

    expect(search).toHaveBeenCalledTimes(1);
    expect(lastContent(client, 1)).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_062_1", content: searchResult },
    ]);
    expect(lastContent(client, 2)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_062_2",
        content: expect.stringContaining(searchResult),
        is_error: true,
      },
    ]);
    expect(lastContent(client, 2)).toEqual([
      expect.objectContaining({ content: expect.stringContaining("already called search_docs") }),
    ]);
    expect(result.stoppedOn).toBeNull();
  });

  it("stops on the next repeat without running the tool or asking again", async () => {
    const { search, handlers } = setup();
    const client = fakeClient([
      fixture("calls-search"),
      fixture("calls-search-again"),
      fixture("calls-search-third"),
    ]);
    const result = await runWithRepeatGuard(client, question, handlers);

    expect(search).toHaveBeenCalledTimes(1);
    expect(client.requests).toHaveLength(3);
    expect(result).toEqual({
      answer: null,
      stoppedOn: { name: "search_docs", input: { query: "export invoices csv", limit: 3 } },
    });
  });

  it("does not count a call with a different input as a repeat", async () => {
    const { search, handlers } = setup();
    const client = fakeClient([
      fixture("calls-search"),
      fixture("calls-search-other"),
      fixture("final-answer"),
    ]);
    const result = await runWithRepeatGuard(client, question, handlers);

    expect(search).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenLastCalledWith({ query: "download invoices", limit: 3 });
    expect(lastContent(client, 2)).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_062_4", content: searchResult },
    ]);
    expect(result.stoppedOn).toBeNull();
  });

  it("compares inputs by value, so key order does not matter", () => {
    expect(callKey("search_docs", { a: 1, b: 2 })).toBe(callKey("search_docs", { b: 2, a: 1 }));
    expect(callKey("t", { x: { b: [1, { d: 1, c: 2 }], a: null } })).toBe(
      callKey("t", { x: { a: null, b: [1, { c: 2, d: 1 }] } }),
    );
    expect(callKey("search_docs", { a: 1 })).not.toBe(callKey("search_docs", { a: 2 }));
    expect(callKey("search_docs", { a: 1 })).not.toBe(callKey("other_tool", { a: 1 }));
    expect(callKey("t", { a: [1, 2] })).not.toBe(callKey("t", { a: [2, 1] }));
  });

  it("throws when Claude keeps calling tools past the turn limit", async () => {
    const { handlers } = setup();
    const client = fakeClient([fixture("calls-search")]);
    await expect(runWithRepeatGuard(client, question, handlers, 1)).rejects.toThrow(
      "No answer after 1 turns",
    );
  });
});
