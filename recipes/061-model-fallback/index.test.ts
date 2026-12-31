import { readFileSync } from "node:fs";

import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { askWithFallback, describeResult, isOverloaded } from "./index.js";

const fixture = fixtureLoader(import.meta.url);

/** Build the error the SDK throws for a saved error response. */
function loadError(name: string): Anthropic.APIError {
  const saved = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
  return Anthropic.APIError.generate(
    saved.status,
    saved.body,
    undefined,
    new Headers(saved.headers),
  );
}

const answer = fixture("answer");
const fallbackAnswer = fixture("fallback-answer");
/** The fallback model id comes from the saved response, so no id is written here. */
const fallbackModel = fallbackAnswer.model;
const question = "Name three uses for a paperclip.";

describe("061 fall back to a second model when the first is overloaded", () => {
  it("answers with MODEL and sends one request when it is not busy", async () => {
    const client = fakeClient([answer]);

    await expect(askWithFallback(client, question, { fallbackModel })).resolves.toEqual({
      text: "Hold papers, reset a phone, pick a lock.",
      model: answer.model,
      fellBack: false,
    });
    expect(client.requests).toEqual([
      { model: MODEL, max_tokens: 512, messages: [{ role: "user", content: question }] },
    ]);
  });

  it("sends the same request to the fallback model after a 529", async () => {
    const client = fakeClient([loadError("overloaded-529.json"), fallbackAnswer]);
    const seen: (number | undefined)[] = [];

    const result = await askWithFallback(client, question, {
      fallbackModel,
      system: "Answer in one line.",
      maxTokens: 64,
      onFallback: (error) => seen.push(error.status),
    });

    expect(result).toEqual({
      text: "Clip pages, hang a picture, clean a groove.",
      model: fallbackModel,
      fellBack: true,
    });
    expect(seen).toEqual([529]);
    const [first, second] = client.requests;
    expect(first).toEqual({
      model: MODEL,
      max_tokens: 64,
      system: "Answer in one line.",
      messages: [{ role: "user", content: question }],
    });
    expect(second).toEqual({ ...first, model: fallbackModel });
    expect(describeResult(result)).toBe(`${fallbackModel} answered (fell back)`);
  });

  it("also falls back after a 503", async () => {
    const client = fakeClient([loadError("unavailable-503.json"), fallbackAnswer]);

    const result = await askWithFallback(client, question, { fallbackModel });

    expect(result.fellBack).toBe(true);
    expect(client.requests.map((request) => request.model)).toEqual([MODEL, fallbackModel]);
  });

  it.each([
    ["bad-request-400.json", Anthropic.BadRequestError, 400],
    ["auth-401.json", Anthropic.AuthenticationError, 401],
    ["rate-limit-429.json", Anthropic.RateLimitError, 429],
  ] as const)("throws %s without trying the fallback", async (file, errorClass, status) => {
    const client = fakeClient([loadError(file), fallbackAnswer]);
    let called = false;

    const promise = askWithFallback(client, question, {
      fallbackModel,
      onFallback: () => (called = true),
    });

    await expect(promise).rejects.toBeInstanceOf(errorClass);
    await expect(promise).rejects.toMatchObject({ status });
    expect(client.requests).toHaveLength(1);
    expect(called).toBe(false);
  });

  it("throws the fallback's own error when the fallback fails too", async () => {
    const client = fakeClient([
      loadError("overloaded-529.json"),
      loadError("unavailable-503.json"),
    ]);

    await expect(askWithFallback(client, question, { fallbackModel })).rejects.toMatchObject({
      status: 503,
      requestID: "req_fixture_061_2",
    });
    expect(client.requests).toHaveLength(2);
  });

  it("counts only 529 and 503 as overloaded", () => {
    expect(isOverloaded(loadError("overloaded-529.json"))).toBe(true);
    expect(isOverloaded(loadError("unavailable-503.json"))).toBe(true);
    expect(isOverloaded(loadError("rate-limit-429.json"))).toBe(false);
    expect(isOverloaded(new Error("Overloaded"))).toBe(false);
  });

  it("describes an answer from MODEL without the fallback note", () => {
    expect(describeResult({ text: "", model: "primary", fellBack: false })).toBe(
      "primary answered",
    );
  });
});
