/**
 * Checks that a hand-written fixture looks like a real Messages API response.
 * Each problem is one string that starts with the file name and the field, so a
 * failing test says exactly where to look.
 */

const STOP_REASONS = [
  "end_turn",
  "max_tokens",
  "stop_sequence",
  "tool_use",
  "pause_turn",
  "refusal",
];
const REQUIRED_TOKENS = ["input_tokens", "output_tokens"];
const OPTIONAL_TOKENS = ["cache_creation_input_tokens", "cache_read_input_tokens"];

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** True when the parsed JSON is a saved message, not some other file such as a chunk list. */
export function isMessageFixture(json: unknown): json is Json {
  return isObject(json) && json.type === "message";
}

/** The recipe number in a fixtures path, like `"006"` for `recipes/006-weather-tool/...`. */
export function recipeNumberOf(file: string): string | undefined {
  return /(?:^|\/)recipes\/(\d{3})-[^/]+\//.exec(file)?.[1];
}

/** Problems with a fixture id like `msg_fixture_006_1`: its format, then its recipe number. */
function idProblems(
  file: string,
  field: string,
  prefix: string,
  value: unknown,
  number: string | undefined,
): string[] {
  const id = typeof value === "string" ? value : undefined;
  const match = id ? new RegExp(`^${prefix}_fixture_(\\d{3})_[1-9]\\d*$`).exec(id) : null;
  if (!match) {
    return [
      `${file}: ${field} should look like ${prefix}_fixture_<NNN>_<n>, got ${JSON.stringify(value)}`,
    ];
  }
  if (number && match[1] !== number) {
    return [`${file}: ${field} ${id} should use the recipe number ${number}`];
  }
  return [];
}

function contentProblems(file: string, content: unknown, number: string | undefined): string[] {
  if (!Array.isArray(content)) return [`${file}: content should be an array`];
  if (content.length === 0) return [`${file}: content should not be empty`];
  const problems: string[] = [];
  content.forEach((block: unknown, i) => {
    const field = `content[${i}]`;
    if (!isObject(block) || typeof block.type !== "string") {
      problems.push(`${file}: ${field}.type should be a string`);
    } else if (block.type === "text" && typeof block.text !== "string") {
      problems.push(`${file}: ${field}.text should be a string`);
    } else if (block.type === "tool_use") {
      if (typeof block.id !== "string" || block.id === "") {
        problems.push(`${file}: ${field}.id should be a non-empty string`);
      } else {
        problems.push(...idProblems(file, `${field}.id`, "toolu", block.id, number));
      }
      if (typeof block.name !== "string" || block.name === "") {
        problems.push(`${file}: ${field}.name should be a non-empty string`);
      }
      if (!isObject(block.input)) problems.push(`${file}: ${field}.input should be an object`);
    }
  });
  return problems;
}

function usageProblems(file: string, usage: unknown): string[] {
  if (!isObject(usage)) return [`${file}: usage should be an object`];
  const problems: string[] = [];
  for (const key of REQUIRED_TOKENS) {
    if (!isCount(usage[key])) problems.push(`${file}: usage.${key} should be a whole number >= 0`);
  }
  for (const key of OPTIONAL_TOKENS) {
    if (key in usage && usage[key] !== null && !isCount(usage[key])) {
      problems.push(`${file}: usage.${key} should be null or a whole number >= 0`);
    }
  }
  return problems;
}

/** Every way a message fixture differs from the Messages API response shape. */
export function messageProblems(file: string, json: Json): string[] {
  const problems: string[] = [];
  const number = recipeNumberOf(file);
  problems.push(...idProblems(file, "id", "msg", json.id, number));
  if (json.role !== "assistant") problems.push(`${file}: role should be "assistant"`);
  if (typeof json.model !== "string" || json.model === "") {
    problems.push(`${file}: model should be a non-empty string`);
  }
  problems.push(...contentProblems(file, json.content, number));

  const stopReason = json.stop_reason;
  if (typeof stopReason !== "string" || !STOP_REASONS.includes(stopReason)) {
    problems.push(`${file}: stop_reason should be one of ${STOP_REASONS.join(", ")}`);
  }
  if (!("stop_sequence" in json)) {
    problems.push(`${file}: stop_sequence should be present (null unless a stop sequence hit)`);
  } else if (stopReason === "stop_sequence" && typeof json.stop_sequence !== "string") {
    problems.push(
      `${file}: stop_sequence should be the matched string when stop_reason is "stop_sequence"`,
    );
  } else if (stopReason !== "stop_sequence" && json.stop_sequence !== null) {
    problems.push(`${file}: stop_sequence should be null when stop_reason is not "stop_sequence"`);
  }

  // A tool_use block cut short by max_tokens is incomplete; any other one ends the turn.
  const hasToolUse =
    Array.isArray(json.content) &&
    json.content.some((block: unknown) => isObject(block) && block.type === "tool_use");
  if (hasToolUse && stopReason !== "max_tokens" && stopReason !== "tool_use") {
    problems.push(
      `${file}: stop_reason should be "tool_use" when content has a complete tool_use block`,
    );
  }

  problems.push(...usageProblems(file, json.usage));
  return problems;
}

/** The ids of the tool_use blocks in a message fixture, in order. */
export function toolUseIds(json: Json): string[] {
  if (!Array.isArray(json.content)) return [];
  return json.content
    .filter((block: unknown): block is Json => isObject(block) && block.type === "tool_use")
    .map((block) => block.id)
    .filter((id): id is string => typeof id === "string");
}

/**
 * Ids used more than once, with the files that use each. A file maps to one id
 * (a message id) or to a list of ids (its tool_use ids).
 */
export function duplicateIds(ids: Map<string, string | readonly string[]>): string[] {
  const byId = new Map<string, string[]>();
  for (const [file, value] of ids) {
    for (const id of typeof value === "string" ? [value] : value) {
      byId.set(id, [...(byId.get(id) ?? []), file]);
    }
  }
  return [...byId]
    .filter(([, files]) => files.length > 1)
    .map(([id, files]) => `${id} is used by ${[...new Set(files)].join(", ")}`);
}
