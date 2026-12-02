import { expect, it, vi } from "vitest";
import { readSessionBundle, listBundleConversations, type SessionBundleClient } from "./read";

function client(overrides: Record<string, unknown> = {}): SessionBundleClient {
  return {
    fetchAgents: vi.fn(async () => ({
      entries: [
        { agent: { id: "a", workspaceId: "w", title: "A" } },
        { agent: { id: "other", workspaceId: "other", title: "Other" } },
      ],
    })),
    fetchAgentTimeline: vi.fn(async () => ({
      agent: {
        id: "a",
        workspaceId: "w",
        cwd: "/approved/project",
        title: "A",
        provider: "claude",
        model: "model",
      },
      error: null,
      gap: false,
      staleCursor: false,
      hasOlder: true,
      hasNewer: false,
      entries: [
        {
          timestamp: "now",
          item: {
            type: "user_message",
            text: "Review",
            images: [{ data: "excluded-binary-image" }],
          },
        },
        {
          timestamp: "now",
          item: {
            type: "tool_call",
            name: "Bash",
            status: "completed",
            detail: {
              type: "shell",
              command: "npm test",
              exitCode: 0,
              output: "password=command-secret",
            },
          },
        },
      ],
    })),
    getCheckoutDiff: vi.fn(async () => ({
      error: null,
      files: [
        { path: "file", hunks: [{ lines: [{ type: "add", content: "API_KEY=diff-secret" }] }] },
      ],
    })),
    ...overrides,
  } as unknown as SessionBundleClient;
}

it("lists only the requested workspace and reads diff from host-authorized agent cwd", async () => {
  const host = client();
  expect(await listBundleConversations(host, "w")).toEqual({
    conversations: [{ id: "a", title: "A" }],
    nextCursor: null,
  });
  const bundle = await readSessionBundle(host, "w", "a", true);
  expect(host.getCheckoutDiff).toHaveBeenCalledWith("/approved/project", { mode: "uncommitted" });
  expect(bundle.selection.partial).toBe(true);
  expect(bundle.verification).toHaveLength(1);
  expect(JSON.stringify(bundle)).not.toMatch(
    /diff-secret|command-secret|excluded-binary-image|approved\/project/,
  );
});

it("does not read a diff unless explicitly requested", async () => {
  const host = client();
  expect((await readSessionBundle(host, "w", "a", false)).workingTreeDiff).toBeNull();
  expect(host.getCheckoutDiff).not.toHaveBeenCalled();
});

it("browser links exclude hidden/tool/image/diff content after scanning split secrets across the full source", async () => {
  const host = client();
  const timeline = await host.fetchAgentTimeline("a");
  timeline.entries = [
    {
      ...timeline.entries[0],
      item: { type: "reasoning", text: "-----BEGIN PRIVATE KEY-----\nhidden-key-start" },
    },
    {
      ...timeline.entries[0],
      item: {
        type: "assistant_message",
        text: "hidden-key-end\n-----END PRIVATE KEY-----\nVisible conclusion",
      },
    },
    {
      ...timeline.entries[0],
      item: { type: "user_message", text: "hello", images: [{ data: "private-image" }] },
    },
    timeline.entries[1],
  ] as typeof timeline.entries;
  vi.mocked(host.fetchAgentTimeline).mockResolvedValue(timeline);
  const bundle = await readSessionBundle(host, "w", "a", false, true);
  expect(bundle.transcript.map((entry) => entry.kind)).toEqual([
    "assistant_message",
    "user_message",
  ]);
  expect(bundle.transcript[0].text).toBe("[REDACTED]\nVisible conclusion");
  expect(JSON.stringify(bundle)).not.toMatch(/hidden-key|private-image|command-secret|npm test/);
  expect(bundle.verification).toEqual([]);
  expect(bundle.workingTreeDiff).toBeNull();
  expect(host.getCheckoutDiff).not.toHaveBeenCalled();
});
it("browser links reject complete oversized source without omitting it around scanning", async () => {
  const host = client();
  const timeline = await host.fetchAgentTimeline("a");
  timeline.entries[1].item = {
    type: "assistant_message",
    text: "x".repeat(64001),
  } as (typeof timeline.entries)[number]["item"];
  vi.mocked(host.fetchAgentTimeline).mockResolvedValue(timeline);
  await expect(readSessionBundle(host, "w", "a", false, true)).rejects.toMatchObject({
    code: "SESSION_BUNDLE_TOO_LARGE",
  });
});

it("previews oversized command output as an explicit omission after scanning split secrets", async () => {
  const host = client();
  const timeline = await host.fetchAgentTimeline("a");
  timeline.entries = [
    {
      ...timeline.entries[0],
      item: {
        type: "assistant_message",
        text: "public output ".repeat(6_000) + "-----BEGIN PRIVATE KEY-----\nprivate-body-one",
      },
    },
    {
      ...timeline.entries[1],
      item: {
        type: "assistant_message",
        text: "private-body-two\n-----END PRIVATE KEY-----\nUseful conclusion",
      },
    },
    {
      ...timeline.entries[1],
      item: {
        type: "tool_call",
        callId: "large-command",
        name: "Bash",
        status: "completed",
        error: null,
        detail: { type: "shell", command: "npm test", output: "x".repeat(112_161), exitCode: 0 },
      },
    },
  ];
  vi.mocked(host.fetchAgentTimeline).mockResolvedValue(timeline);
  const bundle = await readSessionBundle(host, "w", "a", false);
  expect(bundle.transcript).toHaveLength(3);
  expect(bundle.transcript[0].text).toContain("Entry omitted");
  expect(bundle.transcript[1].text).toContain("Useful conclusion");
  expect(bundle.transcript[2].text).toContain("Entry omitted");
  expect(bundle.verification).toEqual([]);
  expect(bundle.selection.partial).toBe(true);
  expect(bundle.selection.description).toContain("2 entries omitted");
  expect(JSON.stringify(bundle)).not.toMatch(/private-body-one|private-body-two/);
  expect(bundle.redactions).toBeGreaterThan(0);
});

it("keeps later command evidence attached to its original transcript index", async () => {
  const host = client();
  const timeline = await host.fetchAgentTimeline("a");
  const tool = timeline.entries[1].item;
  if (tool.type !== "tool_call" || tool.detail.type !== "shell") throw new Error("Invalid fixture");
  timeline.entries = [
    {
      ...timeline.entries[1],
      item: {
        ...tool,
        detail: { ...tool.detail, output: "x".repeat(64_001) },
      },
    },
    timeline.entries[0],
    timeline.entries[1],
  ];
  vi.mocked(host.fetchAgentTimeline).mockResolvedValue(timeline);
  const bundle = await readSessionBundle(host, "w", "a", false);
  expect(bundle.transcript[0].text).toContain("Entry omitted");
  expect(bundle.transcript[2].text).toContain("npm test");
  expect(bundle.verification).toHaveLength(1);
  expect(JSON.parse(bundle.verification[0])).toMatchObject({
    transcriptIndex: 2,
    command: "npm test",
  });
});

it("stops on host denial without exposing its raw error or attempting diff access", async () => {
  const host = client({
    fetchAgentTimeline: vi.fn(async () => {
      throw new Error("credential=private /absolute/path");
    }),
  });
  await expect(readSessionBundle(host, "w", "a", true)).rejects.toMatchObject({
    code: "SESSION_BUNDLE_READ_FAILED",
  });
  expect(host.getCheckoutDiff).not.toHaveBeenCalled();
});

it("rejects a foreign workspace before reading its diff", async () => {
  const host = client();
  await expect(readSessionBundle(host, "other", "a", true)).rejects.toMatchObject({
    code: "SESSION_BUNDLE_READ_FAILED",
  });
  expect(host.getCheckoutDiff).not.toHaveBeenCalled();
});

it("rejects truncated or unavailable diffs instead of calling them complete", async () => {
  const host = client({
    getCheckoutDiff: vi.fn(async () => ({ error: null, files: [], diffTooLarge: true })),
  });
  await expect(readSessionBundle(host, "w", "a", true)).rejects.toMatchObject({
    code: "SESSION_BUNDLE_READ_FAILED",
  });
});
