import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Prices in dollars per million tokens. Look them up for your model and pass them in. */
export interface Prices {
  input: number;
  output: number;
  /** Needed only if you use prompt caching: tokens written to the cache. */
  cacheWrite?: number;
  /** Needed only if you use prompt caching: tokens read from the cache. */
  cacheRead?: number;
}

/** The cost of one response in dollars, split by token type. */
export interface Cost {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
  total: number;
}

export interface PricedAnswer {
  text: string;
  usage: Anthropic.Usage;
  cost: Cost;
}

function dollars(kind: keyof Prices, tokens: number, pricePerMillion: number | undefined): number {
  if (tokens === 0) return 0;
  // Failing is better than leaving these tokens out and reporting a cost that is too low.
  if (pricePerMillion === undefined) {
    throw new Error(`costOf: ${tokens} ${kind} tokens were used, but prices.${kind} is not set`);
  }
  return (tokens * pricePerMillion) / 1_000_000;
}

/**
 * Work out what a response cost from its `usage`.
 *
 * `input_tokens` does not include cached tokens. Those are counted in their
 * own two fields, which can be null, and each has its own price.
 */
export function costOf(usage: Anthropic.Usage, prices: Prices): Cost {
  const input = dollars("input", usage.input_tokens, prices.input);
  const output = dollars("output", usage.output_tokens, prices.output);
  const cacheWrite = dollars(
    "cacheWrite",
    usage.cache_creation_input_tokens ?? 0,
    prices.cacheWrite,
  );
  const cacheRead = dollars("cacheRead", usage.cache_read_input_tokens ?? 0, prices.cacheRead);
  return { input, output, cacheWrite, cacheRead, total: input + output + cacheWrite + cacheRead };
}

/** Ask one question and return the answer together with what it cost. */
export async function askWithCost(
  client: MessagesClient,
  question: string,
  prices: Prices,
): Promise<PricedAnswer> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [{ role: "user", content: question }],
  });
  return { text: textOf(response), usage: response.usage, cost: costOf(response.usage, prices) };
}

// Run directly, with your model's input and output prices per million tokens:
// ANTHROPIC_API_KEY=... npx tsx recipes/005-token-usage-cost/index.ts <input> <output>
if (isMain(import.meta.url)) {
  const [input, output] = process.argv.slice(2).map(Number);
  if (!input || !output) {
    console.error("Usage: index.ts <input price> <output price> (dollars per million tokens)");
    process.exit(1);
  }
  const { text, usage, cost } = await askWithCost(
    createClient(),
    "Why is the sky blue? One sentence.",
    { input, output },
  );
  console.log(text);
  console.log(`tokens: ${usage.input_tokens} in, ${usage.output_tokens} out`);
  console.log(`cost: $${cost.total.toFixed(6)}`);
}
