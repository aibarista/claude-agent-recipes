import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** One test case: a user message and what a good answer must contain. */
export interface PromptCase {
  id: string;
  input: string;
  expected: string;
}

/** Decides whether one answer passes its case. */
export type PassRule = (answer: string, testCase: PromptCase) => boolean;

/** The default rule: the answer contains `expected`, ignoring case. */
export const containsExpected: PassRule = (answer, { expected }) =>
  answer.toLowerCase().includes(expected.toLowerCase());

/** What one prompt did on one case. A request that failed has `error` and no `answer`. */
export interface Run {
  passed: boolean;
  answer?: string;
  error?: string;
}

/** A case where only one of the two prompts passed, with both runs side by side. */
export interface Disagreement {
  id: string;
  input: string;
  expected: string;
  onlyPassed: "a" | "b";
  a: Run;
  b: Run;
}

export interface PromptComparison {
  total: number;
  passed: { a: number; b: number };
  /** Passed divided by total, from 0 to 1. */
  passRate: { a: number; b: number };
  disagreements: Disagreement[];
}

export interface CompareOptions {
  passRule?: PassRule;
  maxTokens?: number;
}

/** Send one case with one system prompt. A failed request becomes a failed run, not a crash. */
async function runCase(
  client: MessagesClient,
  system: string,
  testCase: PromptCase,
  messages: Anthropic.MessageParam[],
  passRule: PassRule,
  maxTokens: number,
): Promise<Run> {
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      // A fresh copy for each prompt, so both get exactly the same user messages.
      messages: structuredClone(messages),
    });
    const answer = textOf(response);
    return { passed: passRule(answer, testCase), answer };
  } catch (error) {
    return { passed: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Run every case once with system prompt A and once with B, one request at a time, and
 * report the pass count of each prompt plus the cases where only one of them passed.
 */
export async function comparePrompts(
  client: MessagesClient,
  systemA: string,
  systemB: string,
  cases: PromptCase[],
  options: CompareOptions = {},
): Promise<PromptComparison> {
  const { passRule = containsExpected, maxTokens = 256 } = options;
  if (cases.length === 0) throw new Error("comparePrompts: no cases to run");
  const ids = new Set(cases.map((testCase) => testCase.id));
  if (ids.size !== cases.length) throw new Error("comparePrompts: case ids must be unique");

  const passed = { a: 0, b: 0 };
  const disagreements: Disagreement[] = [];
  for (const testCase of cases) {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: testCase.input }];
    const a = await runCase(client, systemA, testCase, messages, passRule, maxTokens);
    const b = await runCase(client, systemB, testCase, messages, passRule, maxTokens);
    if (a.passed) passed.a += 1;
    if (b.passed) passed.b += 1;
    if (a.passed !== b.passed) {
      const { id, input, expected } = testCase;
      disagreements.push({ id, input, expected, onlyPassed: a.passed ? "a" : "b", a, b });
    }
  }
  const total = cases.length;
  return {
    total,
    passed,
    passRate: { a: passed.a / total, b: passed.b / total },
    disagreements,
  };
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/050-compare-prompts/index.ts
if (isMain(import.meta.url)) {
  const facts =
    "Refunds take 5 business days. Addresses can be changed on the account page until the " +
    "order ships. We ship to the US and Canada.";
  const systemA = "You are a support assistant for an online shop. Be brief.";
  const systemB = `You are a support assistant for an online shop. Be brief. Facts: ${facts}`;
  const cases: PromptCase[] = [
    { id: "refunds", input: "How long do refunds take?", expected: "5 business days" },
    { id: "address", input: "Can I change my delivery address?", expected: "account page" },
    { id: "canada", input: "Do you ship to Canada?", expected: "yes" },
  ];
  const result = await comparePrompts(createClient(), systemA, systemB, cases);
  const pct = (rate: number) => `${Math.round(rate * 100)}%`;
  console.log(`A passed ${result.passed.a}/${result.total} (${pct(result.passRate.a)})`);
  console.log(`B passed ${result.passed.b}/${result.total} (${pct(result.passRate.b)})`);
  for (const d of result.disagreements) {
    console.log(`\n[${d.id}] only ${d.onlyPassed.toUpperCase()} passed (expected "${d.expected}")`);
    console.log(`  A: ${d.a.answer ?? `error: ${d.a.error}`}`);
    console.log(`  B: ${d.b.answer ?? `error: ${d.b.error}`}`);
  }
}
