# 027 · Compare two images

Send a before and an after image in one user message, each with a short text label in front of
it, and get back a list of what changed. Both files are checked before any request is made.

## What it shows

- `compareContent` builds the message as five blocks in a fixed order: `Before:`, the first
  image, `After:`, the second image, then the question. Putting each label right before its image
  is how Claude knows which image is which; the order of the blocks is the only link between them.
- Each image is read from bytes and sent as a base64 `image` block. The `media_type` comes from
  the file's first bytes (JPEG, PNG, GIF or WebP), not from its name.
- A file that is not one of those four types throws `Unsupported image (before)` or
  `Unsupported image (after)` before the client is called, so it costs nothing.
- The prompt asks for one change per line starting with `- `. `parseChanges` keeps only those
  lines, so an extra "Here is the list:" line does not end up in the result. `- No changes`
  becomes an empty list.

## Good to know

- You can send many images in one request. Label each one in text ("Image 1:", "Before:") and
  refer to those labels in the question, rather than "the first one" or "the left one".
- Each image costs input tokens by its size. Crop screenshots to the part that matters to make
  small differences easier to see and the request cheaper. See the
  [vision docs](https://platform.claude.com/docs/en/build-with-claude/vision) for limits and cost.
- This compares what is visible. For pixel-exact checks (visual regression tests), diff the
  images in code first and ask Claude to describe only the regions that differ.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/027-compare-images/index.ts before.png after.png
```

## Test it

```bash
pnpm test recipes/027-compare-images
```

The fixtures hold `before.png` (a red square at the top left, 83 bytes) and `after.png` (a blue
square at the bottom right, 80 bytes), both 8×8 PNGs made for this recipe, `notes.txt`, a text
file that is not an image, and two saved answers: `changes.json` with two changes and
`no-changes.json`. The tests check the order of the blocks sent, that each base64 image decodes
to the same bytes as its file, the full request, the parsed list, the empty list, and that a text
file in either place is rejected with no request made.
