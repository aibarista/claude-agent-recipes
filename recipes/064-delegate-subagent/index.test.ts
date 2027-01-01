import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { MAIN_SYSTEM, runWithDelegation, SUB_SYSTEM, TOOLS } from "./index.js";

const fixture = fixtureLoader(import.meta.url);

const question = "Write two sentences about the Eiffel Tower for a school newsletter.";
const task =
  "Check these claims: 1) The Eiffel Tower was finished in 1889. 2) It is about 330 metres tall.";
const subAnswer =
  "1) Correct: it was finished in March 1889. 2) Correct: it is about 330 metres tall with its antennas.";
const finalAnswer =
  "The Eiffel Tower was finished in 1889 for the World's Fair in Paris. " +
  "Today it stands about 330 metres tall.";

/** The content of the last message in request `index` (the tool results it carries). */
function lastContent(client: ReturnType<typeof fakeClient>, index: number) {
  return client.requests[index]?.messages.at(-1)?.content;
}

describe("064 delegate to a sub-agent", () => {
  it("sends the question to the main agent with the delegate tool", async () => {
    const client = fakeClient([fixture("main-answer")]);
    const result = await runWithDelegation(client, question);

    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      system: MAIN_SYSTEM,
      tools: TOOLS,
      messages: [{ role: "user", content: question }],
    });
    expect(result).toEqual({ answer: finalAnswer, tasks: [] });
  });

  it("gives the sub-agent its own system prompt, only the task text and no tools", async () => {
    const client = fakeClient([
      fixture("main-delegates"),
      fixture("sub-answer"),
      fixture("main-answer"),
    ]);
    await runWithDelegation(client, question);

    expect(client.requests[1]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      system: SUB_SYSTEM,
      messages: [{ role: "user", content: task }],
    });
    expect(client.requests[1]).not.toHaveProperty("tools");
    expect(JSON.stringify(client.requests[1])).not.toContain("newsletter");
  });

  it("sends the sub-agent's answer back as the tool result and returns the final text", async () => {
    const client = fakeClient([
      fixture("main-delegates"),
      fixture("sub-answer"),
      fixture("main-answer"),
    ]);
    const result = await runWithDelegation(client, question);

    expect(client.requests).toHaveLength(3);
    expect(client.requests[2]?.system).toBe(MAIN_SYSTEM);
    expect(client.requests[2]?.messages).toHaveLength(3);
    expect(lastContent(client, 2)).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_064_1", content: subAnswer },
    ]);
    expect(result).toEqual({ answer: finalAnswer, tasks: [task] });
  });

  it("answers a delegation past the limit with an error instead of another call", async () => {
    const client = fakeClient([
      fixture("main-delegates"),
      fixture("sub-answer"),
      fixture("main-delegates-again"),
      fixture("main-answer"),
    ]);
    const result = await runWithDelegation(client, question, { maxDelegations: 1 });

    expect(client.requests).toHaveLength(4);
    expect(client.requests.filter((r) => r.system === SUB_SYSTEM)).toHaveLength(1);
    expect(lastContent(client, 3)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_064_2",
        content: expect.stringContaining("Delegation limit reached (1 per run)"),
        is_error: true,
      },
    ]);
    expect(result).toEqual({ answer: finalAnswer, tasks: [task] });
  });

  it("does not delegate at all when the limit is 0", async () => {
    const client = fakeClient([fixture("main-delegates"), fixture("main-answer")]);
    const result = await runWithDelegation(client, question, { maxDelegations: 0 });

    expect(client.requests).toHaveLength(2);
    expect(lastContent(client, 1)).toEqual([
      expect.objectContaining({ tool_use_id: "toolu_fixture_064_1", is_error: true }),
    ]);
    expect(result.tasks).toEqual([]);
  });

  it("throws when the main agent keeps calling tools past the turn limit", async () => {
    const client = fakeClient([fixture("main-delegates"), fixture("sub-answer")]);
    await expect(runWithDelegation(client, question, { maxTurns: 1 })).rejects.toThrow(
      "No answer after 1 turns",
    );
  });
});
