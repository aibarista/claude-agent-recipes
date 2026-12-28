import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** The most steps a plan may have. A longer plan is rejected before any step runs. */
export const MAX_STEPS = 5;

export interface PlanRun {
  /** The steps Claude planned, in order. */
  plan: string[];
  /** One result per step, in plan order. */
  stepResults: string[];
  /** The final answer, written from the step results. */
  answer: string;
  /** Requests sent: 1 plan + one per step + 1 answer. */
  requests: number;
}

/** The planning prompt. It names the same cap that `parsePlan` checks. */
export function planSystem(maxSteps = MAX_STEPS): string {
  return `Plan how to do the task in the user's message. Reply with a JSON array of short steps,
as strings, in the order to do them, for example ["First step", "Second step"]. Use at most
${maxSteps} steps. Each step must be something you can do by writing text. Reply with the JSON
array only.`;
}

export const STEP_SYSTEM = `You are working through a plan, one step at a time. The user's message
holds the task, the whole plan, and the results of the steps done so far. Do only the step you are
asked to do, building on the earlier results. Reply with the result of that step only.`;

export const ANSWER_SYSTEM = `The user's message holds a task, the plan used for it, and the result
of every step. Write the final answer to the task from those results. Do not add facts that the
results do not contain.`;

/** Turn the planning answer into a list of steps, or throw an error that says what is wrong. */
export function parsePlan(answer: string, maxSteps = MAX_STEPS): string[] {
  const json = answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error(`the plan is not JSON: ${answer.slice(0, 80)}`);
  }
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`the plan should be a non-empty JSON array, got ${JSON.stringify(value)}`);
  }
  value.forEach((step: unknown, i) => {
    if (typeof step !== "string" || step.trim() === "") {
      throw new Error(`step ${i + 1} should be text, got ${JSON.stringify(step)}`);
    }
  });
  if (value.length > maxSteps) {
    throw new Error(`the plan has ${value.length} steps, more than the cap of ${maxSteps}`);
  }
  return (value as string[]).map((step) => step.trim());
}

/** The task, the plan, and the results so far, in tags. Shared by the step and answer requests. */
function context(task: string, plan: string[], results: string[]): string {
  const steps = plan.map((step, i) => `${i + 1}. ${step}`).join("\n");
  const done = results.map((result, i) => `<result step="${i + 1}">\n${result}\n</result>`);
  return `<task>\n${task}\n</task>\n<plan>\n${steps}\n</plan>\n<results>\n${done.join("\n")}\n</results>`;
}

/** The user message for step `n` (1-based): everything so far, then which step to do. */
export function stepPrompt(task: string, plan: string[], results: string[], n: number): string {
  return `${context(task, plan, results)}\n\nDo step ${n}: ${plan[n - 1]}`;
}

async function ask(client: MessagesClient, system: string, content: string): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system,
    messages: [{ role: "user", content }],
  });
  return textOf(response);
}

/** Ask for a plan, run each step in its own request, then write the answer from the results. */
export async function planAndRun(
  client: MessagesClient,
  task: string,
  options: { maxSteps?: number } = {},
): Promise<PlanRun> {
  if (task.trim() === "") throw new RangeError("the task is empty");
  const { maxSteps = MAX_STEPS } = options;
  const plan = parsePlan(await ask(client, planSystem(maxSteps), task), maxSteps);

  const stepResults: string[] = [];
  // One at a time: each step sees the results of the steps before it.
  for (let n = 1; n <= plan.length; n++) {
    stepResults.push(await ask(client, STEP_SYSTEM, stepPrompt(task, plan, stepResults, n)));
  }
  const answer = await ask(client, ANSWER_SYSTEM, context(task, plan, stepResults));
  return { plan, stepResults, answer, requests: plan.length + 2 };
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/040-plan-and-run/index.ts
if (isMain(import.meta.url)) {
  const task =
    "Plan a 3-day offsite in Denver for 12 people with a budget of 6,000 dollars, as a short schedule.";
  const result = await planAndRun(createClient(), task);
  result.plan.forEach((step, i) =>
    console.log(`step ${i + 1}: ${step}\n${result.stepResults[i]}\n`),
  );
  console.log(`answer (${result.requests} requests):\n${result.answer}`);
}
