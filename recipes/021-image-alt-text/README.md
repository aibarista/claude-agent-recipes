# 021 · Write alt text for an image

Send an image to Claude as a base64 `image` block and get back one short sentence of alt text.
The media type comes from the first bytes of the file, not from its name, and an unsupported file
is rejected before any request is made.

## What it shows

- `detectMediaType` reads the file's magic number: `FF D8 FF` for JPEG, `89 50 4E 47 0D 0A 1A 0A`
  for PNG, `GIF87a` or `GIF89a` for GIF, and `RIFF` + `WEBP` at byte 8 for WebP. Anything else
  gives `undefined`. A `.txt` renamed to `.png` is still caught.
- `imageBlock` turns the bytes into
  `{ type: "image", source: { type: "base64", media_type, data } }`, with the detected type.
- `altText` puts the image first and a short prompt after it in the same user message, keeps
  `max_tokens` small because the answer is one sentence, and returns the trimmed text.
- An unsupported file throws `Unsupported image` before the client is called, so it costs nothing
  and gives a clearer error than a 400 from the API.

## Good to know

- The API checks that `media_type` matches the data. Sending a PNG labelled `image/jpeg` is an
  error, which is why the type is read from the bytes and not guessed from the file extension.
- Large images are scaled down by the API and cost input tokens by their size. See the
  [vision docs](https://platform.claude.com/docs/en/build-with-claude/vision) for the current
  limits and token cost.
- Good alt text says what the image shows in context. If you know where the image will be used,
  add that to the prompt (for example "on a product page for running shoes").

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/021-image-alt-text/index.ts <image.png>
```

## Test it

```bash
pnpm test recipes/021-image-alt-text
```

The fixtures hold `square.png`, an 8×8 PNG made for this recipe (a red square on white, 99 bytes),
`square.txt`, a text file that is not an image, and `alt-text.json`, a saved answer. The tests
check each supported type from its header bytes, the files that are rejected, the block that is
sent and that its data decodes to the same bytes, the full request, the trimmed answer, and that
the text file is rejected with no request made.
