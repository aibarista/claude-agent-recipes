import Anthropic from "@anthropic-ai/sdk";

import { MODEL, textOf } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

type Batch = Anthropic.Messages.MessageBatch;
type BatchLine = Anthropic.Messages.MessageBatchIndividualResponse;
type BatchRequest = Anthropic.Messages.BatchCreateParams.Request;

/**
 * The three batch calls this recipe needs. The real `Anthropic` client fits it,
 * and tests pass a small fake that returns saved batches and result lines.
 */
export interface BatchesClient {
  messages: {
    batches: {
      create(params: { requests: BatchRequest[] }): Promise<Batch>;
      retrieve(batchId: string): Promise<Batch>;
      results(batchId: string): Promise<AsyncIterable<BatchLine>>;
    };
  };
}

export interface BatchOptions {
  maxTokens?: number;
  /** Time between status checks. Batches are slow, so the default is one minute. */
  pollIntervalMs?: number;
  /** Give up after this many checks. The default covers 24 hours at one check a minute. */
  maxPolls?: number;
  /** How to wait between checks. Tests pass a fake so they never wait. */
  sleep?: (ms: number) => Promise<void>;
}

export interface Answer {
  customId: string;
  prompt: string;
  text: string;
}

export interface Failure {
  customId: string;
  prompt: string;
  /** Why there is no answer. Retry these prompts in a new batch if you need them. */
  type: "errored" | "expired" | "canceled";
  /** The API's error message, for `errored` results only. */
  error?: string;
}

export interface BatchRun {
  batchId: string;
  /** Answers in the order of the prompts, whatever order the results came in. */
  answers: Answer[];
  failed: Failure[];
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The `custom_id` for the prompt at `index`: unique in the batch, and only [a-zA-Z0-9_-]. */
export function customIdFor(index: number): string {
  return `prompt-${index}`;
}

/** One batch request per prompt, each a normal Messages API request with its own id. */
export function buildBatchRequests(prompts: string[], maxTokens = 512): BatchRequest[] {
  return prompts.map((prompt, index) => ({
    custom_id: customIdFor(index),
    params: { model: MODEL, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] },
  }));
}

/** Check the batch until `processing_status` is `ended`, waiting between checks. */
export async function waitForBatch(
  client: BatchesClient,
  batchId: string,
  options: BatchOptions = {},
): Promise<Batch> {
  const { pollIntervalMs = 60_000, maxPolls = 24 * 60, sleep = wait } = options;
  for (let poll = 1; poll <= maxPolls; poll++) {
    const batch = await client.messages.batches.retrieve(batchId);
    if (batch.processing_status === "ended") return batch;
    if (poll < maxPolls) await sleep(pollIntervalMs);
  }
  throw new Error(`Batch ${batchId} has not ended after ${maxPolls} checks`);
}

/**
 * Send every prompt in one message batch, wait for it to end, then match each
 * result line back to its prompt by `custom_id`.
 */
export async function runBatch(
  client: BatchesClient,
  prompts: string[],
  options: BatchOptions = {},
): Promise<BatchRun> {
  if (prompts.length === 0) throw new Error("A batch needs at least one prompt");
  const requests = buildBatchRequests(prompts, options.maxTokens);
  const created = await client.messages.batches.create({ requests });
  await waitForBatch(client, created.id, options);

  const promptById = new Map(requests.map((request, i) => [request.custom_id, prompts[i] ?? ""]));
  const answers: Answer[] = [];
  const failed: Failure[] = [];
  for await (const line of await client.messages.batches.results(created.id)) {
    const prompt = promptById.get(line.custom_id);
    if (prompt === undefined) throw new Error(`Result for unknown custom_id ${line.custom_id}`);
    const { result } = line;
    if (result.type === "succeeded") {
      answers.push({ customId: line.custom_id, prompt, text: textOf(result.message) });
    } else if (result.type === "errored") {
      failed.push({
        customId: line.custom_id,
        prompt,
        type: "errored",
        error: result.error.error.message,
      });
    } else {
      failed.push({ customId: line.custom_id, prompt, type: result.type });
    }
  }

  const order = (item: { customId: string }) =>
    requests.findIndex((r) => r.custom_id === item.customId);
  answers.sort((a, b) => order(a) - order(b));
  failed.sort((a, b) => order(a) - order(b));
  return { batchId: created.id, answers, failed };
}

// Run directly (this can take minutes, up to 24 hours):
// ANTHROPIC_API_KEY=... npx tsx recipes/063-message-batches/index.ts
if (isMain(import.meta.url)) {
  const prompts = [
    "Name a fruit that is yellow.",
    "Name a planet with rings.",
    "Name a bird that cannot fly.",
  ];
  const run = await runBatch(new Anthropic(), prompts, {
    pollIntervalMs: 30_000,
  });
  for (const answer of run.answers) console.log(`${answer.prompt} → ${answer.text}`);
  for (const failure of run.failed) console.log(`${failure.prompt} → ${failure.type}, retry it`);
}
