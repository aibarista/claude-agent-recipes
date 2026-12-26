import { readFileSync } from "node:fs";

import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askSafely, describeError, WHAT_TO_DO } from "./index.js";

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

const answer = loadFixture(new URL("./fixtures/answer.json", import.meta.url));

describe("032 tell API errors apart", () => {
  it("returns the text when the request works", async () => {
    const client = fakeClient([answer]);

    await expect(askSafely(client, "Say hello in five words.")).resolves.toEqual({
      ok: true,
      text: "Hello there, nice to meet.",
    });
    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 512,
        messages: [{ role: "user", content: "Say hello in five words." }],
      },
    ]);
  });

  it("calls a 400 a request to fix, with the API's message and request id", async () => {
    const client = fakeClient([loadError("bad-request-400.json")]);

    await expect(askSafely(client, "Hi")).resolves.toEqual({
      ok: false,
      kind: "fix_request",
      status: 400,
      type: "invalid_request_error",
      requestId: "req_fixture_032_1",
      message: "max_tokens: Input should be greater than or equal to 1",
    });
  });

  it("calls a 401 a key to check", async () => {
    const client = fakeClient([loadError("auth-401.json")]);

    await expect(askSafely(client, "Hi")).resolves.toMatchObject({
      ok: false,
      kind: "check_key",
      status: 401,
      type: "authentication_error",
      message: "invalid x-api-key",
    });
  });

  it("calls a 429 and a 529 something to try later", async () => {
    const client = fakeClient([loadError("rate-limit-429.json"), loadError("overloaded-529.json")]);

    await expect(askSafely(client, "Hi")).resolves.toMatchObject({
      kind: "try_later",
      status: 429,
      type: "rate_limit_error",
      requestId: "req_fixture_032_3",
    });
    await expect(askSafely(client, "Hi")).resolves.toMatchObject({
      kind: "try_later",
      status: 529,
      type: "overloaded_error",
    });
    expect(client.requests).toHaveLength(2);
  });

  it("calls a plain Error unknown, with no status", async () => {
    const client = fakeClient([new Error("cannot read properties of undefined")]);

    await expect(askSafely(client, "Hi")).resolves.toEqual({
      ok: false,
      kind: "unknown",
      message: "cannot read properties of undefined",
    });
  });

  it("sorts other statuses and a dropped connection by class, not by message", () => {
    const status = (code: number) =>
      Anthropic.APIError.generate(code, undefined, "x", new Headers());

    expect(describeError(status(403)).kind).toBe("check_key");
    expect(describeError(status(404)).kind).toBe("fix_request");
    expect(describeError(status(503)).kind).toBe("try_later");
    expect(describeError(status(409)).kind).toBe("unknown");
    expect(describeError(new Anthropic.APIConnectionError({ message: "socket hang up" }))).toEqual({
      ok: false,
      kind: "try_later",
      message: "socket hang up",
    });
    expect(describeError("a thrown string")).toEqual({
      ok: false,
      kind: "unknown",
      message: "a thrown string",
    });
  });

  it("has a line of advice for every kind", () => {
    expect(Object.keys(WHAT_TO_DO).sort()).toEqual([
      "check_key",
      "fix_request",
      "try_later",
      "unknown",
    ]);
  });
});
