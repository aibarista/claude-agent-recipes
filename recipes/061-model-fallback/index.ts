import Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface FallbackOptions {
  /** The model to ask when `MODEL` is overloaded. Passed in, never written here. */
  fallbackModel: string;
  system?: string;
  maxTokens?: number;
  /** Called once, with the error from `MODEL`, just before the fallback request. */
  onFallback?: (error: Anthropic.APIError) => void;
}

export interface FallbackResult {
  text: string;
  /** The model that answered, as the response reports it. */
  model: string;
  /** True when `MODEL` was overloaded and the fallback model answered. */
  fellBack: boolean;
}

/** HTTP statuses that mean "busy right now", so another model may still answer. */
export const OVERLOADED_STATUSES: readonly number[] = [529, 503];

/**
 * True for a 529 `overloaded_error` or a 503. Everything else (400, 401, 429 …)
 * would fail the same way on any model, or is about our account, not the model.
 */
export function isOverloaded(error: unknown): error is Anthropic.APIError {
  return (
    error instanceof Anthropic.APIError &&
    error.status !== undefined &&
    OVERLOADED_STATUSES.includes(error.status)
  );
}

/** The request for one question. Only `model` changes between the two tries. */
function buildRequest(
  question: string,
  options: FallbackOptions,
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: MODEL,
    max_tokens: options.maxTokens ?? 512,
    ...(options.system !== undefined && { system: options.system }),
    messages: [{ role: "user", content: question }],
  };
}

/**
 * Ask with `MODEL`. If it is overloaded, send the same request once to
 * `fallbackModel`. Any other error, and any error from the fallback, is thrown.
 */
export async function askWithFallback(
  client: MessagesClient,
  question: string,
  options: FallbackOptions,
): Promise<FallbackResult> {
  const request = buildRequest(question, options);
  try {
    const message = await client.messages.create(request);
    return { text: textOf(message), model: message.model, fellBack: false };
  } catch (error) {
    if (!isOverloaded(error)) throw error;
    options.onFallback?.(error);
  }

  const message = await client.messages.create({ ...request, model: options.fallbackModel });
  return { text: textOf(message), model: message.model, fellBack: true };
}

/** One line for a log, such as `fallback-model answered (fell back)`. */
export function describeResult(result: FallbackResult): string {
  return `${result.model} answered${result.fellBack ? " (fell back)" : ""}`;
}

// Run directly, with the fallback model as the first argument:
// ANTHROPIC_API_KEY=... npx tsx recipes/061-model-fallback/index.ts <fallback-model>
if (isMain(import.meta.url)) {
  const fallbackModel = process.argv[2];
  if (!fallbackModel) {
    console.error("Pass the fallback model id as the first argument.");
    process.exit(1);
  }
  const result = await askWithFallback(createClient(), "Name three uses for a paperclip.", {
    fallbackModel,
    onFallback: (error) => console.error(`${MODEL} is busy (${error.status}), falling back`),
  });
  console.log(result.text);
  console.log(describeResult(result));
}
