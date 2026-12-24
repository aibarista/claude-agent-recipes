import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL, textOf } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { answerWithQuestions, ASK_USER_TOOL, LIMIT_MESSAGE, MAX_QUESTIONS } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const direct = fixture("direct");
const askDates = fixture("ask-dates");
const askCover = fixture("ask-cover");
const final = fixture("final");
const cappedFinal = fixture("capped-final");

const FULL_REQUEST =
  "Write a short out-of-office reply: I'm away 28 December to 2 January, Sam (sam@example.com) covers.";
const SHORT_REQUEST = "Write a short out-of-office reply for me.";

/** A fake user: answers from a list in order and records every question it got. */
function fakeUser(answers: string[]) {
  const queue = [...answers];
  const asked: string[] = [];
  const ask = async (question: string) => {
    asked.push(question);
    const answer = queue.shift();
    if (answer === undefined) throw new Error(`fakeUser: no answer left for "${question}"`);
    return answer;
  };
  return { ask, asked };
}

/** The tool_result blocks of the last user message of a request. */
function lastResults(request: Anthropic.MessageCreateParamsNonStreaming) {
  const last = request.messages.at(-1);
  return Array.isArray(last?.content) ? last.content : [];
}

describe("026 ask user", () => {
  it("answers at once when nothing is missing, without asking", async () => {
    const client = fakeClient([direct]);
    const user = fakeUser([]);
    const result = await answerWithQuestions(client, FULL_REQUEST, user.ask);

    expect(user.asked).toEqual([]);
    expect(result).toEqual({ text: textOf(direct), questions: [], turns: 1, capped: false });
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]).toMatchObject({
      model: MODEL,
      tools: [ASK_USER_TOOL],
      messages: [{ role: "user", content: FULL_REQUEST }],
    });
    expect(client.requests[0]?.system).toContain("ask_user");
    expect(client.requests[0]).not.toHaveProperty("tool_choice");
  });

  it("passes one question to ask and sends the answer back as the tool_result", async () => {
    const client = fakeClient([askDates, final]);
    const user = fakeUser(["28 December to 2 January"]);
    const result = await answerWithQuestions(client, SHORT_REQUEST, user.ask);

    expect(user.asked).toEqual(["Which dates will you be away?"]);
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: SHORT_REQUEST },
      { role: "assistant", content: askDates.content },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_fixture_026_1",
            content: "28 December to 2 January",
          },
        ],
      },
    ]);
    expect(client.requests[1]).not.toHaveProperty("tool_choice");
    expect(result).toEqual({
      text: textOf(final),
      questions: [
        { question: "Which dates will you be away?", answer: "28 December to 2 January" },
      ],
      turns: 2,
      capped: false,
    });
  });

  it(`allows up to ${MAX_QUESTIONS} questions by default`, async () => {
    const client = fakeClient([askDates, askCover, final]);
    const user = fakeUser(["28 December to 2 January", "Sam, sam@example.com"]);
    const result = await answerWithQuestions(client, SHORT_REQUEST, user.ask);

    expect(user.asked).toEqual([
      "Which dates will you be away?",
      "Who should people contact while you are away?",
    ]);
    expect(lastResults(client.requests[2]!)).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_026_2", content: "Sam, sam@example.com" },
    ]);
    expect(result.questions).toHaveLength(2);
    expect(result).toMatchObject({ turns: 3, capped: false });
  });

  it("refuses a question past the cap and makes Claude answer with tool_choice none", async () => {
    const client = fakeClient([askDates, askCover, cappedFinal]);
    const user = fakeUser(["28 December to 2 January"]);
    const result = await answerWithQuestions(client, SHORT_REQUEST, user.ask, { maxQuestions: 1 });

    expect(user.asked).toEqual(["Which dates will you be away?"]);
    expect(lastResults(client.requests[2]!)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_026_2",
        content: LIMIT_MESSAGE,
        is_error: true,
      },
    ]);
    expect(client.requests[1]).not.toHaveProperty("tool_choice");
    expect(client.requests[2]?.tool_choice).toEqual({ type: "none" });
    expect(client.requests[2]?.tools).toEqual([ASK_USER_TOOL]);
    expect(result).toEqual({
      text: textOf(cappedFinal),
      questions: [
        { question: "Which dates will you be away?", answer: "28 December to 2 January" },
      ],
      turns: 3,
      capped: true,
    });
  });

  it("never calls ask when maxQuestions is 0", async () => {
    const client = fakeClient([askDates, cappedFinal]);
    const user = fakeUser([]);
    const result = await answerWithQuestions(client, SHORT_REQUEST, user.ask, { maxQuestions: 0 });

    expect(user.asked).toEqual([]);
    expect(lastResults(client.requests[1]!)).toMatchObject([{ is_error: true }]);
    expect(result).toMatchObject({ questions: [], turns: 2, capped: true });
  });

  it("reports an empty question as an error and uses up one question", async () => {
    const block = askDates.content[0] as Anthropic.ToolUseBlock;
    const empty = { ...askDates, content: [{ ...block, input: { question: "  " } }] };
    const client = fakeClient([empty, cappedFinal]);
    const user = fakeUser([]);
    const result = await answerWithQuestions(client, SHORT_REQUEST, user.ask, { maxQuestions: 1 });

    expect(user.asked).toEqual([]);
    expect(lastResults(client.requests[1]!)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_026_1",
        content: "ask_user needs a non-empty question.",
        is_error: true,
      },
    ]);
    expect(client.requests[1]).not.toHaveProperty("tool_choice");
    expect(result).toMatchObject({ questions: [], turns: 2, capped: false });
  });

  it("throws when Claude still asks after the limit", async () => {
    const client = fakeClient([askDates, askCover, askCover]);
    const user = fakeUser(["28 December to 2 January"]);

    await expect(
      answerWithQuestions(client, SHORT_REQUEST, user.ask, { maxQuestions: 1 }),
    ).rejects.toThrow("still asked after the limit");
    expect(client.requests).toHaveLength(3);
  });

  it.each([-1, 1.5, Number.NaN])("rejects maxQuestions %s before any request", async (max) => {
    const client = fakeClient([]);
    await expect(
      answerWithQuestions(client, SHORT_REQUEST, fakeUser([]).ask, { maxQuestions: max }),
    ).rejects.toThrow(RangeError);
    expect(client.requests).toEqual([]);
  });
});
