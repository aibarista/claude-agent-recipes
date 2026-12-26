import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** One test case: what goes in, and the answer you expect back. */
export interface EvalCase<I, E> {
  input: I;
  expected: E;
}

/** What happened to one case. A case that threw has `error` and no `actual`. */
export interface CaseResult<I, E> extends EvalCase<I, E> {
  passed: boolean;
  actual?: E;
  error?: string;
}

export interface EvalReport<I, E> {
  total: number;
  passed: number;
  /** Passed divided by total, from 0 to 1. */
  passRate: number;
  results: CaseResult<I, E>[];
}

/**
 * Run `fn` on every case, one at a time, and count how many answers match `expected`.
 * A case that throws counts as a failure and the run goes on, so one bad answer does not
 * hide the score of the rest.
 */
export async function runEval<I, E>(
  cases: EvalCase<I, E>[],
  fn: (input: I) => Promise<E>,
  isMatch: (actual: E, expected: E) => boolean = Object.is,
): Promise<EvalReport<I, E>> {
  if (cases.length === 0) {
    throw new Error("runEval: no cases to run");
  }
  const results: CaseResult<I, E>[] = [];
  for (const { input, expected } of cases) {
    try {
      const actual = await fn(input);
      results.push({ input, expected, actual, passed: isMatch(actual, expected) });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({ input, expected, passed: false, error: message });
    }
  }
  const passed = results.filter((result) => result.passed).length;
  return { total: results.length, passed, passRate: passed / results.length, results };
}

/** A short text report: the score, then one line for each failed case. */
export function formatReport<I, E>(report: EvalReport<I, E>): string {
  const percent = Math.round(report.passRate * 100);
  const lines = [`${report.passed}/${report.total} passed (${percent}%)`];
  for (const result of report.results.filter((r) => !r.passed)) {
    const got = result.error ? `error: ${result.error}` : JSON.stringify(result.actual);
    lines.push(
      `FAIL ${JSON.stringify(result.input)}: expected ${JSON.stringify(result.expected)}, got ${got}`,
    );
  }
  return lines.join("\n");
}

// The function under test: a small ticket classifier that answers with one word.
export const LABELS = ["billing", "bug", "feature", "other"] as const;
export type Label = (typeof LABELS)[number];

export const SYSTEM_PROMPT = `Classify the support ticket in the user's message.
Reply with one word only, one of: ${LABELS.join(", ")}.`;

/** Ask Claude for one label. An answer outside LABELS throws. */
export async function classify(client: MessagesClient, ticket: string): Promise<Label> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 10,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `<ticket>\n${ticket}\n</ticket>` }],
  });
  const answer = textOf(response).trim().toLowerCase();
  const label = LABELS.find((l) => l === answer);
  if (!label) {
    throw new Error(
      `classify: expected one of ${LABELS.join(", ")}, got ${JSON.stringify(answer)}`,
    );
  }
  return label;
}

/** Tickets you have labeled yourself. Grow this list each time you find a mistake. */
export const CASES: EvalCase<string, Label>[] = [
  { input: "I was charged twice this month.", expected: "billing" },
  { input: "The export button does nothing.", expected: "bug" },
  { input: "Please add a dark mode.", expected: "feature" },
  { input: "Let me speak to a manager!", expected: "other" },
];

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/018-eval-harness/index.ts
if (isMain(import.meta.url)) {
  const client = createClient();
  const report = await runEval(CASES, (ticket) => classify(client, ticket));
  console.log(formatReport(report));
}
