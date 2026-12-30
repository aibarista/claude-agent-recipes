# 052 · Return an image from a tool

A tool's result does not have to be text. Here a `get_photo` tool loads a photo from a local
folder and returns it as an `image` block plus a short text caption, so Claude can look at what
the tool produced and describe it.

## What it shows

- `tool_result.content` can be a list of blocks. A photo comes back as
  `[{ type: "image", source: { type: "base64", ... } }, { type: "text", text: "shelf.png (image/png, 118 bytes)" }]`,
  answering the `tool_use_id` of the call that asked for it.
- The `media_type` (`image/png` or `image/jpeg`) is read from the first bytes of the file, not
  from its name, so a renamed text file is caught.
- Everything that can go wrong comes back to Claude as `is_error: true` with a text message,
  not as an exception: a missing file (`No photo named garden.png`), a file that is not an image,
  and a name with folders in it (`../../package.json`), which is refused before anything is
  read. Claude then tells the user what happened.
- The reader is a plain function (`PhotoReader`). `fromFolder(url)` reads from one local folder;
  tests pass the fixtures folder or a stub. Images are never fetched from the web.
- `MAX_TURNS` caps the loop, so a model that keeps asking for photos ends with a clear error
  instead of running up a bill.

## Good to know

- Each image in a tool result costs input tokens by its size, and it stays in the conversation
  for every later request. Scale large screenshots down before returning them.
- Put the caption after the image. A short line with the file name helps Claude tell several
  photos apart when it loads more than one.
- An image block in a tool result counts toward the same per-request image limits as one in a
  user message; see the [vision docs](https://platform.claude.com/docs/en/build-with-claude/vision).

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/052-tool-image/index.ts recipes/052-tool-image/fixtures "What is on the shelf in shelf.png?"
```

## Test it

```bash
pnpm test recipes/052-tool-image
```

The fixtures hold `shelf.png`, a 32×24 drawing of a shelf with four boxes made for this recipe
(118 bytes), and four saved responses: `calls-photo.json` and `final.json` (load the photo, then
describe it), and `calls-missing.json` and `final-missing.json` (ask for a file that is not
there). The tests check the first request, the `[image, text]` tool result with the right
`tool_use_id` and media type, the missing file, a name with folders, a file that is not an image,
and the turn cap.
