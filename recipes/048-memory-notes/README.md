# 048 · Let an agent keep notes

Give Claude two tools, `save_note` and `read_notes`, backed by a note store that outlives one
conversation. The user mentions a preference once ("I'm vegetarian"); Claude saves it. A later,
fresh conversation reads the notes before answering, without resending the old chat.

## What it shows

- Memory as plain tools. Each question starts a new conversation with only the question in
  `messages`; what carries over is what Claude chose to write down, not an ever-growing history.
- The system prompt says when to read (before every answer) and what is worth saving (lasting
  facts and preferences, not questions or one-off requests).
- The `NoteStore` is passed in. A real app keeps one per user in a file or database; the tests
  start with an empty store and look inside it afterwards.
- Notes have a length limit (`MAX_NOTE_LENGTH`, 200 characters). A note that is too long, or
  empty, comes back as a tool error (`is_error: true`) and is not saved, so Claude can retry
  with a shorter one.
- `MAX_TURNS` caps the requests per question. An agent that keeps calling tools throws instead
  of running up a bill.

Claude decides what to save, so anything it writes is shown again in every later conversation.
Keep the notes short, let users see and delete them, and never save secrets in them.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/048-memory-notes/index.ts
```

It asks two questions with the same store and prints both answers and the saved notes.

## Test it

```bash
pnpm test recipes/048-memory-notes
```

The fixtures hold two conversations: the first reads an empty store, saves "The user is
vegetarian." and answers; the second reads that note and answers with it. Another pair saves a
note that is too long, gets an error, then saves a shorter one. The tests check that the second
conversation sends no old history, that its `read_notes` result contains the note, the error
for the long note, and the turn cap.
