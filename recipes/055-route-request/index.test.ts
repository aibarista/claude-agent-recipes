import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { answerRouted, isRoute, parseRoute, pickRoute, ROUTER_SYSTEM, ROUTES } from "./index.js";

const fixture = fixtureLoader(import.meta.url);

const refund = "I was charged twice for my March invoice. Can I get one refunded?";
const crash = "The desktop app crashes with 'error 0x80070005' every time I open a project.";
const office = "Do you have an office in Lisbon?";

/** The request a specialist should get: its own system prompt and the user's message as sent. */
function specialistRequest(
  system: string,
  message: string,
): Anthropic.MessageCreateParamsNonStreaming {
  return { model: MODEL, max_tokens: 1024, system, messages: [{ role: "user", content: message }] };
}

describe("055 route to the right specialist prompt", () => {
  it("asks for one word from the list of allowed routes", async () => {
    const client = fakeClient([fixture("route-billing")]);

    await pickRoute(client, refund);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 10,
        system: ROUTER_SYSTEM,
        messages: [{ role: "user", content: refund }],
      },
    ]);
    for (const route of Object.keys(ROUTES)) {
      expect(ROUTER_SYSTEM).toContain(`- ${route}: `);
    }
    expect(ROUTER_SYSTEM).toContain("Reply with one word only: billing, technical, other.");
  });

  it("sends the message again with the chosen route's system prompt", async () => {
    const client = fakeClient([fixture("route-billing"), fixture("answer-billing")]);

    const result = await answerRouted(client, refund);

    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]).toEqual(specialistRequest(ROUTES.billing.system, refund));
    expect(result).toEqual({
      route: "billing",
      fallback: false,
      text:
        "Sorry about the double charge. Open Settings > Billing > Invoices, pick the March " +
        "invoice and choose Request refund for the duplicate payment.",
    });
  });

  it("trims and lowercases the route before matching it", async () => {
    const client = fakeClient([fixture("route-technical"), fixture("answer-technical")]);

    const result = await answerRouted(client, crash);

    expect(client.requests[1]).toEqual(specialistRequest(ROUTES.technical.system, crash));
    expect(result.route).toBe("technical");
    expect(result.fallback).toBe(false);
    expect(result.text).toMatch(/^1\. Close the app/);
  });

  it("falls back to other when the route is unknown, and says so", async () => {
    const client = fakeClient([fixture("route-unknown"), fixture("answer-other")]);

    const result = await answerRouted(client, office);

    expect(client.requests[1]).toEqual(specialistRequest(ROUTES.other.system, office));
    expect(result).toEqual({
      route: "other",
      fallback: true,
      text: "We do not have an office in Lisbon, but support is available online every day.",
    });
  });

  it("falls back to other when the answer is a sentence instead of one word", async () => {
    const client = fakeClient([fixture("route-sentence")]);

    const choice = await pickRoute(client, refund);

    expect(choice).toEqual({ route: "other", fallback: true, raw: "I think this is billing." });
  });

  it("matches only the exact route names", () => {
    expect(isRoute("billing")).toBe(true);
    expect(isRoute("toString")).toBe(false);
    expect(isRoute("")).toBe(false);
    expect(parseRoute("  OTHER ")).toEqual({ route: "other", fallback: false, raw: "  OTHER " });
    expect(parseRoute("constructor")).toMatchObject({ route: "other", fallback: true });
  });
});
