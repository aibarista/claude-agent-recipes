/**
 * Reads the "By topic" list in the root README: each `- **Topic:**` bullet and
 * the links under it, so a test can check that every recipe sits under exactly
 * one topic.
 */

/** One link in the By topic list and the topic bullet it sits under. */
export interface TopicLink {
  topic: string;
  href: string;
}

/** The lines between the `By topic` heading and the next heading, or [] if there is none. */
export function byTopicLines(markdown: string): string[] {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => /^#{2,6}\s+By topic\s*$/.test(line));
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,6}\s/.test(line));
  return end === -1 ? rest : rest.slice(0, end);
}

/**
 * Every link in the By topic list, in order, with its topic. A line like
 * `- **Tool use:** [006 Weather](./recipes/006-weather-tool/),` starts a topic;
 * indented lines after it belong to the same topic. Links before the first topic
 * bullet are ignored.
 */
export function topicLinks(markdown: string): TopicLink[] {
  const links: TopicLink[] = [];
  let topic: string | undefined;
  for (const line of byTopicLines(markdown)) {
    const bullet = /^[-*]\s+\*\*([^*]+?):?\*\*:?/.exec(line);
    if (bullet?.[1]) topic = bullet[1].trim();
    else if (!/^\s+\S/.test(line)) topic = undefined;
    if (topic === undefined) continue;
    for (const match of line.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (match[1]) links.push({ topic, href: match[1] });
    }
  }
  return links;
}

/** The recipe folder of a link in the form `./recipes/NNN-slug/`, else undefined. */
export function folderOf(href: string): string | undefined {
  return /^\.\/recipes\/(\d{3}-[a-z0-9-]+)\/$/.exec(href)?.[1];
}

/** Folders linked more than once, each as `folder (Topic A, Topic B)`, in order. */
export function listedTwice(links: readonly TopicLink[]): string[] {
  const topics = new Map<string, string[]>();
  for (const { topic, href } of links) {
    const folder = folderOf(href);
    if (folder) topics.set(folder, [...(topics.get(folder) ?? []), topic]);
  }
  return [...topics]
    .filter(([, list]) => list.length > 1)
    .map(([folder, list]) => `${folder} (${list.join(", ")})`);
}
