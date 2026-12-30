import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askAboutPhotos, fromFolder, MAX_TURNS, PHOTO_TOOL, type PhotoReader } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const folder = fromFolder(new URL("./fixtures/", import.meta.url));
const shelf = readFileSync(new URL("./fixtures/shelf.png", import.meta.url));

const question = "What is on the shelf in shelf.png?";

/** The tool_result blocks of the last request the recipe sent. */
const lastResults = (client: ReturnType<typeof fakeClient>) =>
  client.requests.at(-1)?.messages.at(-1);

describe("052 tool image", () => {
  it("offers the photo tool and sends the question as the first request", async () => {
    const client = fakeClient([fixture("calls-photo"), fixture("final")]);
    await askAboutPhotos(client, question, folder);

    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      tools: [PHOTO_TOOL],
      messages: [{ role: "user", content: question }],
    });
  });

  it("returns the photo as [image, text] in the tool_result for that call", async () => {
    const calls = fixture("calls-photo");
    const client = fakeClient([calls, fixture("final")]);
    await askAboutPhotos(client, question, folder);

    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: calls.content },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_fixture_052_1",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: "image/png", data: shelf.toString("base64") },
              },
              { type: "text", text: `shelf.png (image/png, ${shelf.length} bytes)` },
            ],
          },
        ],
      },
    ]);
  });

  it("returns Claude's description of the photo", async () => {
    const answer = await askAboutPhotos(
      fakeClient([fixture("calls-photo"), fixture("final")]),
      question,
      folder,
    );

    expect(answer).toContain("four boxes");
  });

  it("returns a missing file as is_error with a text message instead of throwing", async () => {
    const client = fakeClient([fixture("calls-missing"), fixture("final-missing")]);
    const answer = await askAboutPhotos(client, "Show me garden.png", folder);

    expect(lastResults(client)).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_fixture_052_2",
          content: "No photo named garden.png",
          is_error: true,
        },
      ],
    });
    expect(answer).toContain("couldn't find a photo named garden.png");
  });

  it("refuses a name with folders in it without reading anything", async () => {
    const calls = fixture("calls-photo");
    const sneaky = {
      ...calls,
      content: [{ ...calls.content[1]!, input: { name: "../../package.json" } }],
    } as typeof calls;
    const readPhoto = vi.fn<PhotoReader>();
    const client = fakeClient([sneaky, fixture("final-missing")]);
    await askAboutPhotos(client, question, readPhoto);

    expect(readPhoto).not.toHaveBeenCalled();
    expect(lastResults(client)?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_052_1",
        content: '"../../package.json" is not a plain file name',
        is_error: true,
      },
    ]);
  });

  it("returns a file that is not an image as is_error", async () => {
    const readPhoto: PhotoReader = async () => Buffer.from("just some text");
    const client = fakeClient([fixture("calls-photo"), fixture("final-missing")]);
    await askAboutPhotos(client, question, readPhoto);

    expect(lastResults(client)?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_052_1",
        content: "shelf.png is not a PNG or JPEG image",
        is_error: true,
      },
    ]);
  });

  it("stops with a clear error when Claude keeps calling the tool", async () => {
    const calls = fixture("calls-photo");
    const client = fakeClient(Array.from({ length: MAX_TURNS }, () => calls));

    await expect(askAboutPhotos(client, question, folder)).rejects.toThrow(
      `no final answer after ${MAX_TURNS} requests`,
    );
    expect(client.requests).toHaveLength(MAX_TURNS);
  });
});
