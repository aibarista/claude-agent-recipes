import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { extractMeeting, parseMeeting, retryPrompt, SYSTEM_PROMPT } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const text = "Quarterly planning on March 12, 2026. Invite Ana, Ben, Chen and Dee.";
const meeting = { title: "Quarterly planning", date: "2026-03-12", attendees: 4 };
const attendeesError = 'attendees: expected a whole number of at least 1, got "four"';
const dateError = 'date: expected a YYYY-MM-DD date, got "March 12, 2026"';

describe("033 retry invalid JSON", () => {
  it("returns a valid first answer after one request", async () => {
    const client = fakeClient([fixture("valid")]);

    await expect(extractMeeting(client, text)).resolves.toEqual(meeting);
    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 512,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: text }],
      },
    ]);
  });

  it("sends the first answer and its validation error back, then returns the fix", async () => {
    const client = fakeClient([fixture("attendees-as-text"), fixture("fixed")]);

    await expect(extractMeeting(client, text)).resolves.toEqual(meeting);
    expect(client.requests).toHaveLength(2);

    const retry = client.requests[1];
    expect(retry?.system).toBe(SYSTEM_PROMPT);
    expect(retry?.messages).toEqual([
      { role: "user", content: text },
      {
        role: "assistant",
        content: '{"title": "Quarterly planning", "date": "2026-03-12", "attendees": "four"}',
      },
      { role: "user", content: retryPrompt(attendeesError) },
    ]);
    expect(retry?.messages[2]?.content).toContain(attendeesError);
  });

  it("throws with both errors when the retry is invalid too, without a third request", async () => {
    const client = fakeClient([
      fixture("attendees-as-text"),
      fixture("date-as-words"),
      fixture("valid"),
    ]);

    await expect(extractMeeting(client, text)).rejects.toThrow(
      `extractMeeting: still invalid after one retry. First: ${attendeesError}. Retry: ${dateError}`,
    );
    expect(client.requests).toHaveLength(2);
  });

  it("throws on an answer cut off by max_tokens instead of retrying it", async () => {
    const client = fakeClient([fixture("truncated"), fixture("valid")]);

    await expect(extractMeeting(client, text)).rejects.toThrow(
      "the answer was cut off, raise max_tokens",
    );
    expect(client.requests).toHaveLength(1);
  });

  it("throws on a retry cut off by max_tokens", async () => {
    const client = fakeClient([fixture("attendees-as-text"), fixture("truncated")]);

    await expect(extractMeeting(client, text)).rejects.toThrow("raise max_tokens");
    expect(client.requests).toHaveLength(2);
  });
});

describe("033 parseMeeting", () => {
  it("accepts JSON inside a Markdown code fence", () => {
    expect(
      parseMeeting('```json\n{"title": "Sync", "date": "2026-01-05", "attendees": 2}\n```'),
    ).toEqual({ title: "Sync", date: "2026-01-05", attendees: 2 });
  });

  it("names an answer that is not JSON at all", () => {
    expect(() => parseMeeting("Sure! The meeting is on March 12.")).toThrow(
      "the answer is not JSON: Sure! The meeting is on March 12.",
    );
  });

  it("rejects a missing title and a fractional attendee count", () => {
    expect(() => parseMeeting('{"date": "2026-01-05", "attendees": 2}')).toThrow(
      "title: expected text, got undefined",
    );
    expect(() => parseMeeting('{"title": "Sync", "date": "2026-01-05", "attendees": 2.5}')).toThrow(
      "attendees: expected a whole number of at least 1, got 2.5",
    );
  });
});
