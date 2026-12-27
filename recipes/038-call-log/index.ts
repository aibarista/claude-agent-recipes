import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** One log entry per call. `ok` says which of the two shapes it is. */
export type CallLogEntry =
  | {
      ok: true;
      /** The model named in the request. */
      model: string;
      latencyMs: number;
      usage: Anthropic.Usage;
      stopReason: Anthropic.StopReason | null;
    }
  | {
      ok: false;
      model: string;
      latencyMs: number;
      /** The error's message. The error itself is still thrown to the caller. */
      error: string;
    };

export interface CallLogOptions {
  /** Where entries go: an array, a logger, a metrics client. Called once per call. */
  log: (entry: CallLogEntry) => void;
  /** A clock in milliseconds. Tests pass a fake one so latencies are exact. */
  now?: () => number;
}

/**
 * Wrap a client so every call is logged. The result is a `MessagesClient` too,
 * so any recipe can take it in place of the real one without changes.
 *
 * Requests go through as they are and responses come back as they are. A
 * failing call is logged, then the same error object is thrown again.
 */
export function withCallLog(client: MessagesClient, options: CallLogOptions): MessagesClient {
  const now = options.now ?? (() => performance.now());
  return {
    messages: {
      async create(params) {
        const start = now();
        try {
          const response = await client.messages.create(params);
          options.log({
            ok: true,
            model: params.model,
            latencyMs: now() - start,
            usage: response.usage,
            stopReason: response.stop_reason,
          });
          return response;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          options.log({ ok: false, model: params.model, latencyMs: now() - start, error: message });
          throw error;
        }
      },
    },
  };
}

/** One line per entry, for a console or a plain text log. */
export function formatEntry(entry: CallLogEntry): string {
  const head = `${entry.model} ${Math.round(entry.latencyMs)}ms`;
  if (!entry.ok) return `${head} error: ${entry.error}`;
  const { input_tokens, output_tokens } = entry.usage;
  return `${head} ${entry.stopReason ?? "no stop_reason"} in=${input_tokens} out=${output_tokens}`;
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/038-call-log/index.ts
if (isMain(import.meta.url)) {
  const client = withCallLog(createClient(), {
    log: (entry) => console.error(formatEntry(entry)),
  });
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 200,
    messages: [{ role: "user", content: "In one sentence, what is a log file?" }],
  });
  console.log(textOf(response));
}
