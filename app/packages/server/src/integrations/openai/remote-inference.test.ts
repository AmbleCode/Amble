import { describe, expect, it, vi } from "vitest";
import { completeOpenAiRemoteInference } from "./remote-inference.js";

const request = {
  messages: [{ role: "user" as const, content: "read a file" }],
  tools: [{ name: "readFile", description: "Read", parameters: {} }],
};

describe("OpenAI remote inference", () => {
  it("sends no executable source tools and returns destination tool requests as data", async () => {
    const fetcher = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(
          JSON.stringify({
            output: [
              {
                type: "message",
                content: [
                  {
                    type: "output_text",
                    text: JSON.stringify({
                      text: "",
                      toolCalls: [{ id: "call-1", name: "readFile", arguments: '{"path":"x"}' }],
                    }),
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;
    const result = await completeOpenAiRemoteInference({
      apiKey: "private",
      model: "gpt",
      request,
      assertAuthorized: () => {},
      fetcher,
    });
    expect(result.toolCalls?.[0]?.name).toBe("readFile");
    const [url, init] = vi.mocked(fetcher).mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ model: "gpt", tools: [], tool_choice: "none", store: false });
    expect(body.input[1].content).toContain("readFile");
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("aborts on caller cancellation and does not return revoked output", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        }),
    ) as unknown as typeof fetch;
    const result = completeOpenAiRemoteInference({
      apiKey: "private",
      model: "gpt",
      request,
      signal: controller.signal,
      assertAuthorized: () => {},
      fetcher,
    });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    controller.abort();
    await expect(result).rejects.toThrow();
  });

  it("rejects unbounded and non-JSON output", async () => {
    const fetcher = vi.fn(
      async () => new Response("x".repeat(262_145), { status: 200 }),
    ) as unknown as typeof fetch;
    await expect(
      completeOpenAiRemoteInference({
        apiKey: "private",
        model: "gpt",
        request,
        assertAuthorized: () => {},
        fetcher,
      }),
    ).rejects.toThrow();
  });
});
