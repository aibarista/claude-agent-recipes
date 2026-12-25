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

/** Runs one tool call and returns its result as text. */
export type RunTool = (name: string, input: unknown) => Promise<string>;

export type BudgetResult =
  | { status: "done"; text: string; spent: number; turns: number }
  | { status: "budget_reached"; spent: number; budget: number; turns: number };

function dollars(kind: keyof Prices, tokens: number, pricePerMillion: number | undefined): number {
  if (tokens === 0) return 0;
  // A missing price would make the total too low, and the budget would stop the loop too late.
  if (pricePerMillion === undefined) {
    throw new Error(`costOf: ${tokens} ${kind} tokens were used, but prices.${kind} is not set`);
  }
  return (tokens * pricePerMillion) / 1_000_000;
}

/** What one response cost in dollars, from its `usage`. Cached tokens have their own prices. */
export function costOf(usage: Anthropic.Usage, prices: Prices): number {
  return (
    dollars("input", usage.input_tokens, prices.input) +
    dollars("output", usage.output_tokens, prices.output) +
    dollars("cacheWrite", usage.cache_creation_input_tokens ?? 0, prices.cacheWrite) +
    dollars("cacheRead", usage.cache_read_input_tokens ?? 0, prices.cacheRead)
  );
}

/**
 * Run a tool loop that adds up the cost of every response. Once the total reaches `budget`
 * (in dollars), it stops before the next request and returns `budget_reached` with the amount
 * spent. A final answer is always returned, even if that last response went over the budget.
 */
export async function runWithBudget(
  client: MessagesClient,
  prompt: string,
  options: { tools: Anthropic.Tool[]; runTool: RunTool; prices: Prices; budget: number },
): Promise<BudgetResult> {
  const { tools, runTool, prices, budget } = options;
  if (!Number.isFinite(budget) || budget <= 0) {
    throw new RangeError(`budget must be a positive number of dollars, got ${budget}`);
  }
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: prompt }];
  let spent = 0;

  for (let turn = 1; ; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools,
      // A copy, so each request keeps the history it was sent with.
      messages: [...messages],
    });
    spent += costOf(response.usage, prices);

    if (response.stop_reason !== "tool_use") {
      return { status: "done", text: textOf(response), spent, turns: turn };
    }
    // Check before running the tools: their results would only be sent in a request we skip.
    if (spent >= budget) {
      return { status: "budget_reached", spent, budget, turns: turn };
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      const content = await runTool(block.name, block.input);
      results.push({ type: "tool_result", tool_use_id: block.id, content });
    }
    messages.push(
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    );
  }
}

export const ORDER_TOOL: Anthropic.Tool = {
  name: "lookup_order",
  description: "Look up the status of one order by its id, such as A-1001.",
  input_schema: {
    type: "object",
    properties: { order_id: { type: "string" } },
    required: ["order_id"],
  },
};

// Run directly, with your model's input and output prices per million tokens and a budget:
// ANTHROPIC_API_KEY=... npx tsx recipes/028-cost-budget/index.ts <input> <output> <budget>
if (isMain(import.meta.url)) {
  const [input, output, budget] = process.argv.slice(2).map(Number);
  if (!input || !output || !budget) {
    console.error("Usage: index.ts <input price> <output price> <budget in dollars>");
    process.exit(1);
  }
  const result = await runWithBudget(createClient(), "Have orders A-1001 and A-1002 shipped?", {
    tools: [ORDER_TOOL],
    runTool: async (_name, args) => {
      const { order_id } = args as { order_id: string };
      return order_id === "A-1001" ? "shipped on 21 December" : "being packed";
    },
    prices: { input, output },
    budget,
  });
  console.log(result.status === "done" ? result.text : "Stopped: budget reached.");
  console.log(`spent: $${result.spent.toFixed(6)} in ${result.turns} turns`);
}
