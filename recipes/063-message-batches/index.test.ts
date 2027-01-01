import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import { MODEL } from "../../shared/client.js";
import {
  buildBatchRequests,
  customIdFor,
  runBatch,
  waitForBatch,
  type BatchesClient,
} from "./index.js";

type Batch = Anthropic.Messages.MessageBatch;
type BatchLine = Anthropic.Messages.MessageBatchIndividualResponse;

function load<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(`./fixtures/${file}`, import.meta.url), "utf8")) as T;
}

const inProgress = load<Batch>("batch-in-progress.json");
const ended = load<Batch>("batch-ended.json");
const resultLines = load<BatchLine[]>("results.json");

const prompts = [
  "Name a fruit that is yellow.",
  "Name a planet with rings.",
  "Name a large ocean.",
  "Name a bird that cannot fly.",
];

/**
 * A fake batches client: `create` returns the in-progress batch, each `retrieve`
 * returns the next saved status, and `results` yields the saved lines in file order.
 */
function fakeBatches(statuses: Batch[], lines: BatchLine[] = resultLines) {
  const queue = [...statuses];
  const calls: string[] = [];
  const created: { requests: Anthropic.Messages.BatchCreateParams.Request[] }[] = [];
  const client: BatchesClient = {
    messages: {
      batches: {
        async create(params) {
          calls.push("create");
          created.push(params);
          return inProgress;
        },
        async retrieve(batchId) {
          calls.push(`retrieve ${batchId}`);
          const next = queue.shift();
          if (!next) throw new Error("fakeBatches: no saved status left");
          return next;
        },
        async results(batchId) {
          calls.push(`results ${batchId}`);
          return (async function* () {
            yield* lines;
          })();
        },
      },
    },
  };
  return { client, calls, created };
}

const noWait = () => vi.fn((_ms: number) => Promise.resolve());

describe("063 message batches", () => {
  it("sends one request per prompt, each with a unique custom_id and MODEL", async () => {
    const { client, created } = fakeBatches([ended]);
    await runBatch(client, prompts, { sleep: noWait(), maxTokens: 64 });

    expect(created).toHaveLength(1);
    const requests = created[0]?.requests ?? [];
    expect(requests).toHaveLength(prompts.length);
    expect(new Set(requests.map((r) => r.custom_id)).size).toBe(prompts.length);
    expect(requests[3]).toEqual({
      custom_id: "prompt-3",
      params: { model: MODEL, max_tokens: 64, messages: [{ role: "user", content: prompts[3] }] },
    });
  });

  it("checks the batch until it has ended, sleeping between checks", async () => {
    const { client, calls } = fakeBatches([inProgress, inProgress, ended]);
    const sleep = noWait();
    await runBatch(client, prompts, { sleep, pollIntervalMs: 5_000 });

    expect(calls).toEqual([
      "create",
      "retrieve msgbatch_fixture_063_1",
      "retrieve msgbatch_fixture_063_1",
      "retrieve msgbatch_fixture_063_1",
      "results msgbatch_fixture_063_1",
    ]);
    expect(sleep.mock.calls).toEqual([[5_000], [5_000]]);
  });

  it("matches results to prompts by custom_id when they arrive out of order", async () => {
    const { client } = fakeBatches([ended]);
    const run = await runBatch(client, prompts, { sleep: noWait() });

    expect(run.batchId).toBe("msgbatch_fixture_063_1");
    expect(run.answers).toEqual([
      { customId: "prompt-0", prompt: prompts[0], text: "A banana is yellow." },
      { customId: "prompt-3", prompt: prompts[3], text: "The kiwi cannot fly." },
    ]);
  });

  it("reports errored and expired results separately so only those are retried", async () => {
    const { client } = fakeBatches([ended]);
    const run = await runBatch(client, prompts, { sleep: noWait() });

    expect(run.failed).toEqual([
      { customId: "prompt-1", prompt: prompts[1], type: "expired" },
      { customId: "prompt-2", prompt: prompts[2], type: "errored", error: "Internal server error" },
    ]);
    expect(run.failed.map((f) => f.prompt)).toEqual([prompts[1], prompts[2]]);
  });

  it("gives up after maxPolls checks and never reads results", async () => {
    const { client, calls } = fakeBatches([inProgress, inProgress, inProgress]);
    const sleep = noWait();

    await expect(runBatch(client, prompts, { sleep, maxPolls: 3 })).rejects.toThrow(
      "Batch msgbatch_fixture_063_1 has not ended after 3 checks",
    );
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(calls).not.toContain("results msgbatch_fixture_063_1");
  });

  it("throws on a result whose custom_id was never sent", async () => {
    const stray: BatchLine = { custom_id: "prompt-9", result: { type: "expired" } };
    const { client } = fakeBatches([ended], [stray]);

    await expect(runBatch(client, prompts, { sleep: noWait() })).rejects.toThrow(
      "Result for unknown custom_id prompt-9",
    );
  });

  it("refuses an empty list of prompts without creating a batch", async () => {
    const { client, calls } = fakeBatches([ended]);

    await expect(runBatch(client, [])).rejects.toThrow("at least one prompt");
    expect(calls).toEqual([]);
  });

  it("returns the ended batch from waitForBatch", async () => {
    const { client } = fakeBatches([inProgress, ended]);
    const batch = await waitForBatch(client, "msgbatch_fixture_063_1", { sleep: noWait() });

    expect(batch.processing_status).toBe("ended");
    expect(batch.request_counts).toMatchObject({ succeeded: 2, errored: 1, expired: 1 });
  });

  it("builds custom_ids that fit the API's allowed characters", () => {
    const ids = buildBatchRequests(prompts).map((r) => r.custom_id);

    expect(ids).toEqual([0, 1, 2, 3].map(customIdFor));
    for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });
});
