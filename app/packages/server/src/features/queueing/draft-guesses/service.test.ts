import { describe, expect, it, vi } from "vitest";
import { parseDraftGuessesRequest } from "./commands.js";
import { DraftGuesses, parseDraftGuessesText } from "./service.js";

describe("parseDraftGuessesRequest", () => {
  it("extracts valid drafts and ignores other prompts", () => {
    expect(parseDraftGuessesRequest("/guess-draft Can you")).toBe("Can you");
    expect(parseDraftGuessesRequest("  /guess-draft   hello world")).toBe("  hello world");
    expect(parseDraftGuessesRequest("/btw hi")).toBeUndefined();
    expect(parseDraftGuessesRequest("normal message")).toBeUndefined();
  });

  it("rejects too-short or over-long drafts", () => {
    expect(() => parseDraftGuessesRequest("/guess-draft hi")).toThrow("DRAFT_GUESSES_INVALID");
    expect(() => parseDraftGuessesRequest(`/guess-draft ${"a".repeat(2001)}`)).toThrow(
      "DRAFT_GUESSES_INVALID",
    );
  });
});

describe("parseDraftGuessesText", () => {
  it("keeps leading space on next continuations, deduplicates, and enforces bounds", () => {
    const parsed = parseDraftGuessesText(
      '```json\n{"next":[{"text":" check the logs"},{"text":" check   the logs"},{"text":", please"},{"text":"' +
        "x".repeat(61) +
        '"},{"text":" and run tests"},{"text":" extra"}],"replies":[{"text":"Can you check the logs?"},{"text":"can you check the logs?"},{"text":"Can you run the tests?"}]}\n```',
    );
    expect(parsed).toEqual({
      next: [" check the logs", ", please", " and run tests"],
      replies: ["Can you check the logs?", "Can you run the tests?"],
    });
  });

  it("returns empty arrays for malformed output", () => {
    expect(parseDraftGuessesText("not json")).toEqual({ next: [], replies: [] });
    expect(parseDraftGuessesText(null)).toEqual({ next: [], replies: [] });
  });
});

describe("DraftGuesses", () => {
  it("runs source inference with no tools and returns serialized continuations and replies", async () => {
    const complete = vi.fn(
      async () =>
        '{"text":"{\\"next\\":[{\\"text\\":\\" the build\\"}],\\"replies\\":[{\\"text\\":\\"Check the build logs\\"}]}","toolCalls":[]}',
    );
    const client = { provider: "opencode" };
    const agent = {
      identity: {},
      provider: "opencode",
      model: "local/qwen",
      workspaceId: "ws-1",
      cwd: "/tmp/ws",
    };
    const service = new DraftGuesses({
      read: () => agent,
      recent: async () => [
        { type: "user_message", text: "CI failed" },
        { type: "assistant_message", text: "Let me inspect the error." },
      ],
      source: () => ({
        assertAuthorized: () => {},
        getClient: () => client as never,
        getCatalog: async () => [{ provider: "opencode", id: "local/qwen", label: "Qwen" }],
        getInferenceConfig: () => ({
          isolation: "openai-compatible" as const,
          localModel: {
            baseUrl: "http://127.0.0.1:11434/v1",
            modelId: "qwen",
            provider: "ollama" as const,
            apiKey: "secret-key",
            contextLength: 8192,
          },
        }),
        completeLocalInference: complete,
      }),
    });

    const result = await service.guess({
      agentId: "a1",
      draft: "Please check",
      assertCurrent: async () => {},
      assertCurrentSync: () => {},
    });
    expect(JSON.parse(result.answer)).toEqual({
      next: [{ text: " the build" }],
      replies: [{ text: "Check the build logs" }],
    });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(complete.mock.calls[0])).not.toContain('"tools":[{');
  });
});
