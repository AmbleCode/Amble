import { describe, expect, it } from "vitest";
import { createUserMessage, type StreamItem, type UserMessageInput } from "@/types/stream";
import {
  appendPromptToDraft,
  buildPromptSearchItems,
  collectRecentPrompts,
  isPromptSearchShortcut,
  RECENT_PROMPTS_LIMIT,
} from "./model";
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

describe("person-only filtering and prompt search ranking", () => {
  it("excludes agent-sent, system, and guest messages while keeping person prompts", () => {
    const agentBody = "Sent by another agent";
    const personBody = "Person's own message";
    const agentEnvelope = `${agentBody}\n\n<paseo-message id="a-1" source="{&quot;kind&quot;:&quot;agent-message&quot;,&quot;agentId&quot;:&quot;bot-1&quot;}" length="${agentBody.length}"/>`;
    const personEnvelope = `${personBody}\n\n<paseo-message id="u-1" length="${personBody.length}"/>`;

    const items: StreamItem[] = [
      userMessage({ id: "peer", text: "From worker agent", sender: { id: "worker-1" } }),
      userMessage({ id: "env-agent", text: agentEnvelope }),
      userMessage({ id: "sys", text: "<paseo-system>daemon notice</paseo-system>" }),
      userMessage({ id: "spoken", text: "<spoken-input>  Run unit tests  </spoken-input>" }),
      userMessage({ id: "env-person", text: personEnvelope }),
    ];

    expect(collectRecentPrompts(items).map((prompt) => prompt.text)).toEqual([
      personBody,
      "Run unit tests",
    ]);
  });

  it("pins starred prompts above recent prompts and ranks exact titles first", () => {
    const items = buildPromptSearchItems({
      query: "review",
      scope: "all",
      agentId: "agt-1",
      workspaceId: "ws-1",
      starred: [
        {
          id: "star-1",
          text: "Inspect every changed file carefully",
          title: "Review",
          createdAt: 100,
          lastUsedAt: null,
        },
        {
          id: "star-2",
          text: "Review the authentication diffs",
          title: null,
          createdAt: 200,
          lastUsedAt: null,
        },
      ],
      localPrompts: [
        {
          id: "rec-1",
          text: "Review database migrations",
          excerpt: "Review database migrations",
          createdAt: 5000,
          agentId: "agt-1",
          workspaceId: "ws-1",
        },
        {
          id: "dup",
          text: "Review the authentication diffs",
          excerpt: "Review the authentication diffs",
          createdAt: 6000,
          agentId: "agt-1",
          workspaceId: "ws-1",
        },
      ],
      remotePrompts: [],
      now: 10_000,
    });

    expect(items.map((entry) => entry.id)).toEqual(["star-1", "star-2", "rec-1"]);
    expect(items[0]?.starredId).toBe("star-1");
    expect(items[2]?.starredId).toBeNull();
  });

  it("filters recent prompts by scope while keeping starred prompts pinned", () => {
    const base = {
      query: "",
      agentId: "agt-1",
      workspaceId: "ws-1",
      projectId: "prj-1",
      starred: [
        { id: "star-1", text: "Pinned prompt", title: null, createdAt: 10, lastUsedAt: null },
      ],
      localPrompts: [
        {
          id: "t1",
          text: "Current thread prompt",
          excerpt: "Current thread prompt",
          createdAt: 30,
          agentId: "agt-1",
          workspaceId: "ws-1",
          projectId: "prj-1",
        },
        {
          id: "p1",
          text: "Sibling thread prompt",
          excerpt: "Sibling thread prompt",
          createdAt: 25,
          agentId: "agt-2",
          workspaceId: "ws-1",
          projectId: "prj-1",
        },
      ],
      remotePrompts: [
        {
          id: "g1",
          text: "Other workspace prompt",
          excerpt: "Other workspace prompt",
          createdAt: 20,
          agentId: "agt-3",
          workspaceId: "ws-2",
          projectId: "prj-2",
        },
      ],
    };

    expect(buildPromptSearchItems({ ...base, scope: "thread" }).map((item) => item.id)).toEqual([
      "star-1",
      "t1",
    ]);
    expect(buildPromptSearchItems({ ...base, scope: "project" }).map((item) => item.id)).toEqual([
      "star-1",
      "t1",
      "p1",
    ]);
    expect(buildPromptSearchItems({ ...base, scope: "all" }).map((item) => item.id)).toEqual([
      "star-1",
      "t1",
      "p1",
      "g1",
    ]);
  });

  it("recognizes plain Ctrl+R without breaking Ctrl+Shift+R or Cmd+R", () => {
    expect(isPromptSearchShortcut({ key: "r", ctrlKey: true })).toBe(true);
    expect(isPromptSearchShortcut({ key: "R", ctrlKey: true })).toBe(true);
    expect(isPromptSearchShortcut({ key: "r", ctrlKey: true, shiftKey: true })).toBe(false);
    expect(isPromptSearchShortcut({ key: "r", ctrlKey: true, altKey: true })).toBe(false);
    expect(isPromptSearchShortcut({ key: "r", metaKey: true })).toBe(false);
    expect(isPromptSearchShortcut({ key: "r" })).toBe(false);
  });
});
