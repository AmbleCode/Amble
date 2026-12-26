// Memory brought over from another assistant: the person copies a prompt into it and pastes the
// answer back. The prompt is adapted from OpenBot's memory import (MIT, Copyright (c) CopilotKit).

/** Sent to the other assistant by the person, so it is not translated. */
export const MEMORY_PROMPT = `I'm moving to another assistant and want to bring what you know about me. List every memory you have stored about me, and any context you've learned about me from our past conversations. Preserve my words verbatim where possible.

Output everything in a single code block so I can easily copy it, in two sections:

## Instructions
How I've asked you to respond: tone, format, style, "always do X", "never do Y", corrections I've made to your behavior, and my custom instructions, word for word.

## Memories
Everything else: my name, location, job, family and interests; my projects, goals and recurring topics; the tools, languages and frameworks I use; my preferences; and any other context you have stored.

Write one entry per line, starting with "- ". Make each entry a full sentence that makes sense on its own. Do not summarize, group or omit any entries. After the code block, confirm whether that is the complete set or if any remain.`;

export const MEMORY_PASTE_MAX_CHARS = 100_000;
const MAX_ENTRIES = 200;

/** The bulleted lines of a pasted answer, without repeats or facts that are already saved. */
export function readPastedMemories(
  answer: string,
  saved: readonly string[],
  maxChars: number,
): string[] {
  const seen = new Set(saved.map((fact) => fact.trim().toLocaleLowerCase()));
  const entries: string[] = [];
  for (const line of answer.slice(0, MEMORY_PASTE_MAX_CHARS).split(/\r?\n/)) {
    const text = /^\s*[-*•]\s+(.*)$/.exec(line)?.[1]?.trim().slice(0, maxChars);
    if (!text) continue;
    const key = text.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(text);
    if (entries.length === MAX_ENTRIES) break;
  }
  return entries;
}
