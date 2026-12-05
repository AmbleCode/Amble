import { describe, expect, it } from "vitest";
import type { AssistantMessageItem, StreamItem, ToolCallItem } from "@/types/stream";
import { createAssistantMarkdownParser } from "@/utils/assistant-markdown-parser";
import { arrangeReadableToolInterleaving } from "./readable-tool-interleaving";

const timestamp = new Date("2026-09-22T00:00:00.000Z");
const assistant = (id: string, text: string, turnId = "turn-1"): AssistantMessageItem => ({
  kind: "assistant_message",
  id,
  text,
  turnId,
  timestamp,
});
const tool = (id: string, turnId = "turn-1"): ToolCallItem => ({
  kind: "tool_call",
  id,
  turnId,
  timestamp,
  payload: {
    source: "agent",
    data: {
      provider: "codex",
      callId: id,
      name: "Shell",
      status: "completed",
      error: null,
      detail: { type: "unknown", input: null, output: null },
    },
  },
});

describe("readable tool interleaving", () => {
  it("moves a tool run before prose when it split one sentence in history", () => {
    const left = assistant("left", "Users should not need separate");
    const first = tool("pairing");
    const second = tool("shell");
    const right = assistant("right", "tools or manual setup.");
    const source = [left, first, second, right];
    const shown = arrangeReadableToolInterleaving(source, []);
    expect(shown.tail).toEqual([
      first,
      second,
      { ...left, text: "Users should not need separate tools or manual setup." },
    ]);
    expect(shown.head).toEqual([]);
    expect(source).toEqual([left, first, second, right]);
    expect(shown.tail[0]).toBe(first);
    expect(shown.tail[1]).toBe(second);
    expect(arrangeReadableToolInterleaving(source, []).tail).toBe(shown.tail);
  });

  it("keeps a growing live continuation and tool card identities stable", () => {
    const left = assistant("left", "Users should not need separate");
    const call = tool("pairing");
    const tail = [left, call];
    const first = assistant("right", "tools");
    const shown = arrangeReadableToolInterleaving(tail, [first]);
    expect(shown.tail).toEqual([call]);
    expect(shown.head).toEqual([{ ...left, text: "Users should not need separate tools" }]);
    const grown = arrangeReadableToolInterleaving(tail, [
      { ...first, text: "tools or manual setup." },
    ]);
    expect(grown.tail).toBe(shown.tail);
    expect(grown.head[0]).toMatchObject({
      id: left.id,
      text: "Users should not need separate tools or manual setup.",
    });
    expect(tail).toEqual([left, call]);
  });

  it("keeps a bold sentence intact around interleaved subagent activity, live and settled", () => {
    const left = assistant(
      "left",
      "Understood: **Qwen runs on Robinson’s PC, and the MacBook should",
    );
    const first = tool("subagent-start");
    const second = tool("subagent-result");
    const right = assistant(
      "right",
      "use it remotely through Amble.** That’s the direction I’ll validate.",
    );
    const expected =
      "Understood: **Qwen runs on Robinson’s PC, and the MacBook should use it remotely through Amble.** That’s the direction I’ll validate.";
    const tail = [left, first, second];
    const streaming = arrangeReadableToolInterleaving(tail, [right]);
    expect(streaming.tail).toEqual([first, second]);
    expect(streaming.head[0]).toMatchObject({ id: left.id, text: expected });
    const settled = arrangeReadableToolInterleaving([...tail, right], []);
    expect(settled.tail).toEqual([first, second, { ...left, text: expected }]);
    expect(settled.head).toEqual([]);
    expect(createAssistantMarkdownParser().renderInline(expected)).toContain(
      "<strong>Qwen runs on Robinson’s PC, and the MacBook should use it remotely through Amble.</strong>",
    );
  });

  it.each([
    ["finished sentence", "The setup is ready.", "Next, connect the client."],
    ["new paragraph", "The setup is ready\n", "connect the client."],
    ["new paragraph after activity", "The setup is ready", "\n\nconnect the client."],
    ["new thought", "The setup is ready", "Now connect the client."],
  ])("keeps activity in place for a %s", (_label, before, after) => {
    const source = [assistant("left", before), tool("shell"), assistant("right", after)];
    expect(arrangeReadableToolInterleaving(source, []).tail).toBe(source);
  });

  it("keeps a live paragraph break after activity instead of joining its Markdown", () => {
    const left = assistant("left", "Need separate");
    const call = tool("subagent");
    const right = assistant("right", "\n\ncontinue with the next step.");
    const tail = [left, call];
    const shown = arrangeReadableToolInterleaving(tail, [right]);
    expect(shown.tail).toBe(tail);
    expect(shown.head).toEqual([right]);
  });

  it("does not move a tool across turns, a user message, or other activity", () => {
    const left = assistant("left", "Need separate");
    const call = tool("shell");
    const nextTurn = assistant("right", "tools or manual setup.", "turn-2");
    expect(arrangeReadableToolInterleaving([left, call, nextTurn], []).tail).toEqual([
      left,
      call,
      nextTurn,
    ]);
    const notice: StreamItem = {
      kind: "notification",
      sourceType: "notification",
      id: "notice",
      turnId: "turn-1",
      timestamp,
      level: "info",
      message: "Still working",
    };
    const source = [left, call, notice, assistant("right", "tools or manual setup.")];
    expect(arrangeReadableToolInterleaving(source, []).tail).toBe(source);
  });

  it("keeps a spoken response in its original place", () => {
    const left = assistant("left", "Need separate");
    const speech = tool("speech");
    if (speech.payload.source === "agent") speech.payload.data.name = "speak";
    const right = assistant("right", "tools or manual setup.");
    const source = [left, speech, right];
    expect(arrangeReadableToolInterleaving(source, []).tail).toBe(source);
  });
});
