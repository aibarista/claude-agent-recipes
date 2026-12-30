import type Anthropic from "@anthropic-ai/sdk";

import {
  createClient,
  MODEL,
  textOf,
  toolResult,
  toolUseBlocks,
  type MessagesClient,
} from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most products one page returns. */
export const PAGE_SIZE = 3;

/** Most pages one question may fetch, so a tool with many pages cannot run forever. */
export const MAX_PAGES = 3;

export const SEARCH_TOOL: Anthropic.Tool = {
  name: "search_products",
  description:
    `Search the product catalog. Returns at most ${PAGE_SIZE} results and a next_cursor. ` +
    "When next_cursor is not null and you need more results, call again with the same query " +
    "and that cursor. Stop as soon as you have enough to answer.",
  input_schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Words to find in the product name" },
      cursor: { type: "string", description: "next_cursor from the previous page, if any" },
    },
    required: ["query"],
  },
};

export interface Product {
  id: string;
  name: string;
  price: number;
}

/** One page of results. `next_cursor` is null on the last page. */
export interface Page {
  results: Product[];
  next_cursor: string | null;
}

/** Finds one page of products. Throws when the cursor is not one it handed out. */
export type ProductSearch = (query: string, cursor: string | undefined) => Page;

/** A search over a list in memory. The cursor is the offset of the next page, as a string. */
export function catalogSearch(catalog: Product[], pageSize = PAGE_SIZE): ProductSearch {
  return (query, cursor) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = catalog.filter((p) => words.every((w) => p.name.toLowerCase().includes(w)));
    const offset = cursor === undefined ? 0 : Number(cursor);
    if (!Number.isInteger(offset) || offset < 0 || offset >= Math.max(hits.length, 1)) {
      throw new Error(`Unknown cursor: ${cursor}`);
    }
    const end = offset + pageSize;
    return { results: hits.slice(offset, end), next_cursor: end < hits.length ? `${end}` : null };
  };
}

export interface SearchAnswer {
  /** Claude's answer, or null when the page limit stopped the loop first. */
  answer: string | null;
  /** How many pages the tool returned. */
  pages: number;
  /** True when Claude asked for more pages than `maxPages` allows. */
  stoppedEarly: boolean;
}

/** Answer a question about the catalog. Claude pages through search results as it needs. */
export async function askCatalog(
  client: MessagesClient,
  question: string,
  search: ProductSearch,
  maxPages = MAX_PAGES,
): Promise<SearchAnswer> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  let pages = 0;

  for (;;) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: [SEARCH_TOOL],
      messages: [...messages],
    });
    if (response.stop_reason !== "tool_use") {
      return { answer: textOf(response), pages, stoppedEarly: false };
    }

    const calls = toolUseBlocks(response);
    // Every call fetches a page; stop before going past the limit, not after.
    if (pages + calls.length > maxPages) return { answer: null, pages, stoppedEarly: true };

    const results = calls.map((call) => {
      if (call.name !== SEARCH_TOOL.name) throw new Error(`Unknown tool: ${call.name}`);
      const { query, cursor } = call.input as { query: string; cursor?: string };
      try {
        const page = search(query, cursor);
        pages++;
        return toolResult(call, JSON.stringify(page));
      } catch (error) {
        return toolResult(call, (error as Error).message, { isError: true });
      }
    });
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/056-paged-search/index.ts "<question>"
if (isMain(import.meta.url)) {
  const question = process.argv[2] ?? "List every desk lamp under $40.";
  const catalog: Product[] = [
    { id: "p1", name: "Brass desk lamp", price: 45 },
    { id: "p2", name: "Clip-on desk lamp", price: 19 },
    { id: "p3", name: "Floor lamp", price: 80 },
    { id: "p4", name: "LED desk lamp", price: 32 },
    { id: "p5", name: "Folding desk lamp", price: 25 },
    { id: "p6", name: "Desk lamp with USB port", price: 38 },
    { id: "p7", name: "Glass desk lamp", price: 60 },
  ];
  const result = await askCatalog(createClient(), question, catalogSearch(catalog));
  console.log(result.answer ?? `Stopped after ${result.pages} pages without an answer.`);
}
