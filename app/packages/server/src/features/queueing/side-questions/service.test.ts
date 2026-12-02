import { beforeEach, expect, test, vi } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import {
  completeSourceInference,
  type SourceWorkerDependencies,
} from "../../models/remote-models/index.js";
import { SideQuestions } from "./service.js";
import { BusyBehaviorStore } from "./preferences.js";
import { parseSideQuestion } from "./commands.js";

vi.mock("../../models/remote-models/index.js", () => ({ completeSourceInference: vi.fn() }));
const complete = vi.mocked(completeSourceInference);
beforeEach(() => {
  complete.mockReset();
  complete.mockResolvedValue({ text: "The worker is checking tests.", toolCalls: [] });
});
function fixture() {
  let allowed = true;
  const identity = {};
  let model = "configured-small";
  const guard = () => {
    if (!allowed) throw new Error("DENIED");
  };
  const recent = vi.fn(
    async () =>
      [
        { type: "user_message", text: "Check the tests" },
        { type: "tool_call", name: "private-tool", callId: "secret", status: "completed" },
        ...Array.from({ length: 90 }, () => ({
          type: "assistant_message",
          text: "x".repeat(5000),
        })),
      ] as AgentTimelineItem[],
  );
  const client = {} as ReturnType<SourceWorkerDependencies["getClient"]>;
  const source = { assertAuthorized: guard, getClient: () => client } as SourceWorkerDependencies;
  const service = new SideQuestions({
    read: () => ({ identity, provider: "claude", model, workspaceId: "w", cwd: "/approved" }),
    recent,
    source: () => source,
  });
  const ask = () =>
    service.ask({
      agentId: "a",
      question: "What is happening?",
      assertCurrent: async () => guard(),
      assertCurrentSync: guard,
    });
  return {
    service,
    recent,
    ask,
    deny: () => {
      allowed = false;
    },
    change: () => {
      model = "different";
    },
  };
}
test("uses bounded conversation text and no tools in a separate completion", async () => {
  const f = fixture();
  const result = await f.ask();
  expect(result.answer).toBe("The worker is checking tests.");
  const request = complete.mock.calls[0]![0];
  expect(request).toMatchObject({
    provider: "claude",
    model: "configured-small",
    input: { tools: [] },
  });
  const body = JSON.parse(request.input.messages[1]!.content as string);
  expect(
    body.recentContext.reduce((n: number, row: { text: string }) => n + row.text.length, 0),
  ).toBeLessThanOrEqual(16000);
  expect(body.recentContext).toHaveLength(4);
  expect(JSON.stringify(body)).not.toContain("private-tool");
  f.deny();
  expect(result.assertCurrent).toThrow("DENIED");
});
test("denies before reading private context", async () => {
  const f = fixture();
  f.deny();
  await expect(f.ask()).rejects.toThrow("DENIED");
  expect(f.recent).not.toHaveBeenCalled();
  expect(complete).not.toHaveBeenCalled();
});
test.each(["revoke", "model", "close"])("discards an answer after %s", async (kind) => {
  const f = fixture();
  complete.mockImplementationOnce(async () => {
    if (kind === "revoke") f.deny();
    else if (kind === "model") f.change();
    else f.service.close();
    return { text: "private", toolCalls: [] };
  });
  await expect(f.ask()).rejects.toThrow();
});
test("denies tool requests and oversized answers", async () => {
  const f = fixture();
  complete.mockResolvedValueOnce({
    text: "answer",
    toolCalls: [{ id: "1", name: "write_file", arguments: "{}" }],
  });
  await expect(f.ask()).rejects.toThrow("SIDE_QUESTION_INVALID_RESPONSE");
  complete.mockResolvedValueOnce({ text: "x".repeat(8001), toolCalls: [] });
  await expect(f.ask()).rejects.toThrow("SIDE_QUESTION_INVALID_RESPONSE");
});
test("keeps one pending side session per principal/agent and releases it", async () => {
  const f = fixture();
  let resolve!: (value: { text: string; toolCalls: [] }) => void;
  complete.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const first = f.ask();
  await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
  await expect(f.ask()).rejects.toThrow("SIDE_QUESTION_BUSY");
  resolve({ text: "answer", toolCalls: [] });
  await first;
  await expect(f.ask()).resolves.toMatchObject({ answer: expect.any(String) });
});
test("busy preferences preserve existing defaults, isolate users, persist and clear", async () => {
  let saved: unknown = {};
  const store = new BusyBehaviorStore({
    read: async () => saved,
    write: async (value) => {
      saved = structuredClone(value);
    },
  });
  expect(await store.get("user-a")).toBeUndefined();
  await store.set("user-a", "queue", async () => {});
  expect(await store.get("user-a")).toBe("queue");
  expect(await store.get("user-b")).toBeUndefined();
  await expect(
    store.set("user-a", "interrupt", async () => {
      throw new Error("DENIED");
    }),
  ).rejects.toThrow("DENIED");
  expect(await store.get("user-a")).toBe("queue");
  await store.set("user-a", undefined, async () => {});
  expect(await store.get("user-a")).toBeUndefined();
  await expect(store.set("__proto__", "queue", async () => {})).rejects.toThrow(
    "BUSY_BEHAVIOR_INVALID",
  );
});
test("recognizes only exact bounded side-question commands", () => {
  expect(parseSideQuestion("/btw What changed? ")).toBe("What changed?");
  expect(parseSideQuestion("/btween text")).toBeUndefined();
  expect(() => parseSideQuestion("/btw")).toThrow("SIDE_QUESTION_INVALID");
  expect(() => parseSideQuestion(`/btw ${"x".repeat(4001)}`)).toThrow("SIDE_QUESTION_INVALID");
});
