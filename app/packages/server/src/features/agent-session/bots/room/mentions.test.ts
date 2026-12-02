import { describe, expect, it } from "vitest";
import { REPLY_MENTIONS_MAX, parseReplyMentions } from "./mentions.js";
import { HANDOFF_TASK_MAX } from "../bot-escalation/handoff-policy.js";

const room = [
  { botId: "research", name: "Research Bot" },
  { botId: "writer", name: "Writer" },
  { botId: "coordinator-p", name: "Coordinator" },
];
const handoffs = (text: string) =>
  parseReplyMentions(text, room).mentions.flatMap((m) =>
    m.kind === "handoff" ? [`${m.botId}:${m.task}`] : [],
  );

describe("@Name hand-offs in a reply", () => {
  it("reads a mid-message @Name, task", () => {
    expect(handoffs("I found three sources.\n@Writer, turn these into a summary.")).toEqual([
      "writer:turn these into a summary.",
    ]);
  });

  it("matches a name with spaces, without regard to case or spacing", () => {
    expect(handoffs("Over to you: @research   bot: check the dates.")).toEqual([
      "research:check the dates.",
    ]);
  });

  it("needs the whole name and a comma or colon straight after it", () => {
    expect(handoffs("@Writer is great at this")).toEqual([]);
    expect(handoffs("@Write, please")).toEqual([]);
    expect(handoffs("@Writers, please")).toEqual([]);
    expect(handoffs("@Nobody, please")).toEqual([]);
  });

  it("ignores an email address or path that merely contains @", () => {
    expect(handoffs("mail me at me@Writer, or see /x/@Writer, ok")).toEqual([]);
  });

  it("does not trigger inside fenced code, inline code, an indented block or a block quote", () => {
    expect(handoffs("Example:\n```\n@Writer, do it\n```\nDone.")).toEqual([]);
    expect(handoffs("~~~md\n@Writer, do it\n~~~")).toEqual([]);
    expect(handoffs("Say `@Writer, do it` to hand off.")).toEqual([]);
    expect(handoffs("Say ``@Writer, do it`` to hand off.")).toEqual([]);
    expect(handoffs("Format:\n\n    @Writer, do it\n\nEnd.")).toEqual([]);
    expect(handoffs("> @Writer, do it\n> and more")).toEqual([]);
    expect(handoffs("<pre>@Writer, do it</pre>")).toEqual([]);
  });

  it("does not trigger inside a quotation", () => {
    expect(handoffs('The user wrote "@Writer, do it" earlier.')).toEqual([]);
    expect(handoffs("He wrote “@Writer, do it” earlier.")).toEqual([]);
  });

  it("treats an unterminated fence or quote as quoting the rest", () => {
    expect(handoffs("```\n@Writer, do it")).toEqual([]);
    expect(handoffs('She said "@Writer, do it')).toEqual([]);
  });

  it("still triggers on a real mention after a quoted one", () => {
    expect(handoffs("`@Writer, x` is the syntax.\n@Writer, draft the intro.")).toEqual([
      "writer:draft the intro.",
    ]);
  });

  it("ends the task at a blank line or the next mention", () => {
    expect(handoffs("@Writer, draft it.\n\nUnrelated closing words.")).toEqual([
      "writer:draft it.",
    ]);
    expect(handoffs("@Writer, draft it. @Research Bot, verify the dates.")).toEqual([
      "writer:draft it.",
      "research:verify the dates.",
    ]);
  });

  it("keeps a code block that is part of the task", () => {
    expect(handoffs("@Writer, polish this:\n```\nfoo\n\nbar\n```\n\nThanks")).toEqual([
      "writer:polish this:\n```\nfoo\n\nbar\n```",
    ]);
  });

  it("sends at most two per reply and counts the rest as dropped", () => {
    const parsed = parseReplyMentions(
      "@Writer, one. @Research Bot, two. @Coordinator, three.",
      room,
    );
    expect(parsed.mentions).toHaveLength(REPLY_MENTIONS_MAX);
    expect(parsed.dropped).toBe(1);
  });

  it("addresses a Bot once per reply", () => {
    const parsed = parseReplyMentions("@Writer, one. @Writer, again.", room);
    expect(parsed.mentions).toHaveLength(1);
    expect(parsed.dropped).toBe(1);
  });

  it("does not guess between two Bots with the same name", () => {
    const parsed = parseReplyMentions("@Writer, do it.", [
      { botId: "a", name: "Writer" },
      { botId: "b", name: "writer" },
    ]);
    expect(parsed.mentions).toEqual([{ kind: "ambiguous", name: "Writer" }]);
  });

  it("never cuts a long task", () => {
    const parsed = parseReplyMentions(`@Writer, ${"x".repeat(HANDOFF_TASK_MAX + 1)}`, room);
    expect(parsed.mentions).toEqual([{ kind: "too_long", botId: "writer", name: "Writer" }]);
  });

  it("ignores a mention with no task", () => {
    expect(handoffs("@Writer,")).toEqual([]);
  });

  it("reads only a bounded start of a very long reply", () => {
    expect(handoffs(`${"a ".repeat(15_000)}@Writer, late`)).toEqual([]);
  });
});
