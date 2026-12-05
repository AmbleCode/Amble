import { describe, expect, it } from "vitest";
import { createUserMessage, type StreamItem, type UserMessageInput } from "@/types/stream";
import { appendPromptToDraft, collectRecentPrompts, RECENT_PROMPTS_LIMIT } from "./model";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";

const AT = new Date("2024-01-01T00:00:00.000Z");

function userMessage(input: Omit<UserMessageInput, "timestamp">): StreamItem {
  return createUserMessage({ timestamp: AT, ...input });
}

function assistantMessage(id: string): StreamItem {
  return { kind: "assistant_message", id, text: "answer", timestamp: AT };
}

describe("collectRecentPrompts", () => {
  it("returns user prompts newest-first and skips other item kinds", () => {
    const items: StreamItem[] = [
      userMessage({ id: "a", text: "first prompt" }),
      assistantMessage("assistant-1"),
      userMessage({ id: "b", text: "second prompt" }),
    ];

    expect(collectRecentPrompts(items).map((prompt) => prompt.text)).toEqual([
      "second prompt",
      "first prompt",
    ]);
  });

  it("excludes blank user messages", () => {
    const items: StreamItem[] = [
      userMessage({ id: "a", text: "   \n  " }),
      userMessage({ id: "b", text: "keep me" }),
    ];

    expect(collectRecentPrompts(items).map((prompt) => prompt.id)).toEqual(["b"]);
  });

  it("deduplicates a legacy twin that shares only the messageId", () => {
    const items: StreamItem[] = [
      userMessage({ id: "local", clientMessageId: "client-1", text: "local twin" }),
      userMessage({ id: "canonical", messageId: "client-1", text: "canonical twin" }),
    ];

    expect(collectRecentPrompts(items).map((prompt) => prompt.id)).toEqual(["client-1"]);
  });

  it("deduplicates the optimistic and canonical twins that share a clientMessageId but differ by server messageId", () => {
    const items: StreamItem[] = [
      userMessage({ id: "optimistic", clientMessageId: "client-2", text: "shared text" }),
      userMessage({
        id: "canonical",
        clientMessageId: "client-2",
        messageId: "server-2",
        text: "shared text",
      }),
    ];

    const prompts = collectRecentPrompts(items);

    expect(prompts).toHaveLength(1);
    expect(prompts[0]?.id).toBe("client-2");
  });

  it("keeps full text and collapses the excerpt to a single whitespace-normalized string", () => {
    const text = "  explain\n\n\twhy   the parser  \n fails  ";
    const [prompt] = collectRecentPrompts([userMessage({ id: "a", text })]);

    expect(prompt?.text).toBe(text);
    expect(prompt?.excerpt).toBe("explain why the parser fails");
  });

  it.each(["plan", "debug", "multitask", "ask"] as const)(
    "reuses the original %s request without generated mode guidance",
    (mode) => {
      const text = "  inspect\n\n\tthis problem  ";
      const [prompt] = collectRecentPrompts([
        userMessage({ id: "task", text: buildTaskModePrompt({ mode, text }) }),
      ]);

      expect(prompt).toEqual({ id: "task", text, excerpt: "inspect this problem" });
      expect(appendPromptToDraft("Existing draft", prompt!.text)).toBe(`Existing draft\n\n${text}`);
    },
  );

  it("keeps user-authored mode-like text intact", () => {
    const text = "--- Amble task mode: plan (this request only) ---\nPlease explain this line.";
    const [prompt] = collectRecentPrompts([userMessage({ id: "literal", text })]);
    expect(prompt?.text).toBe(text);
  });

  it("does not offer a recognized envelope whose original request is blank", () => {
    expect(
      collectRecentPrompts([
        userMessage({ id: "blank", text: buildTaskModePrompt({ mode: "ask", text: " \n " }) }),
      ]),
    ).toEqual([]);
  });

  it("caps the number of prompts at the limit", () => {
    const items: StreamItem[] = Array.from({ length: RECENT_PROMPTS_LIMIT + 5 }, (_value, index) =>
      userMessage({ id: `prompt-${index}`, text: `prompt ${index}` }),
    );

    const prompts = collectRecentPrompts(items);

    expect(prompts).toHaveLength(RECENT_PROMPTS_LIMIT);
    expect(prompts[0]?.text).toBe(`prompt ${RECENT_PROMPTS_LIMIT + 4}`);
  });
});

describe("appendPromptToDraft", () => {
  it("returns the prompt alone when the draft is empty", () => {
    expect(appendPromptToDraft("", "reuse this")).toBe("reuse this");
  });

  it("appends behind a blank line without trimming the existing draft", () => {
    expect(appendPromptToDraft("keep my trailing  \n", "reuse this")).toBe(
      "keep my trailing  \n\n\nreuse this",
    );
  });
});
