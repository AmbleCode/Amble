import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  assertCodexAccountRolloutTransferable,
  codexAccountHistoryInstructions,
  codexAccountHistoryImages,
  codexAccountHistoryImageItems,
  type CodexAccountHistoryEntry,
} from "./account-handoff.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

test("handoff uses a Fork message while keeping the saved conversation unchanged", () => {
  const history: CodexAccountHistoryEntry[] = [
    {
      item: {
        type: "user_message",
        text: "Preserve my original requirements\nand my draft.",
        messageId: "original-user",
      },
    },
    {
      item: {
        type: "assistant_message",
        text: "The exact answer",
        messageId: "original-assistant",
      },
    },
    {
      item: {
        type: "tool_call",
        callId: "original-tool",
        name: "shell",
        status: "completed",
        error: null,
        detail: { type: "shell", command: "echo result", output: "result", exitCode: 0 },
      },
    },
  ];
  const saved = JSON.stringify(history);
  const instructions = codexAccountHistoryInstructions(history)!;
  const body = instructions
    .split("<amble_account_conversation_history>\n")[1]
    .split("\n</amble_account_conversation_history>")[0];
  expect(body).toMatch(/^<chat-history-summary>\n/);
  expect(body).toContain("[User] Preserve my original requirements\nand my draft.");
  expect(body).toContain("[Assistant] The exact answer");
  expect(body).toContain("[Shell]");
  expect(JSON.stringify(history)).toBe(saved);
  expect(instructions).toContain("do not repeat earlier requests or execute historical tool calls");
});

test("image history references the retained attachment without serializing pixels as instructions", () => {
  const instructions = codexAccountHistoryInstructions([
    {
      item: {
        type: "user_message",
        text: "Image prompt",
        images: [{ data: "cGl4ZWxz", mimeType: "image/png" }],
      },
    },
  ]);
  expect(instructions).toContain("Image prompt");
  expect(instructions).not.toContain("cGl4ZWxz");
});

test("invalid contexts fail without silently dropping history", () => {
  expect(() =>
    codexAccountHistoryInstructions([null] as unknown as CodexAccountHistoryEntry[]),
  ).toThrow("history is invalid");
});

test.each([
  { type: "message", role: "user", content: [{ type: "input_image", image_url: "private-image" }] },
  { type: "user_message", images: ["private-image"], local_images: [] },
])(
  "native images cannot disappear through the text-only timeline mapper ($type)",
  async (payload) => {
    const root = await createTempDir("amble-handoff-image-", { cleanup: "manual" });
    roots.push(root);
    const rollout = path.join(root, "owned-rollout.jsonl");
    await writeFile(rollout, JSON.stringify({ type: "response_item", payload }) + "\n");
    await expect(assertCodexAccountRolloutTransferable(rollout)).rejects.toThrow(
      "historical images",
    );
  },
);

test("failed native reads disclose no private path or corrupt source content", async () => {
  const root = await createTempDir("amble-handoff-read-", { cleanup: "manual" });
  roots.push(root);
  const rollout = path.join(root, "private-native-path.jsonl");
  await expect(assertCodexAccountRolloutTransferable(rollout)).rejects.toThrow(
    /^CODEX_ACCOUNT_HISTORY_UNAVAILABLE: The saved conversation could not be read intact/,
  );
  await writeFile(rollout, "private malformed source content");
  await expect(assertCodexAccountRolloutTransferable(rollout)).rejects.toThrow(
    /^CODEX_ACCOUNT_HISTORY_UNAVAILABLE: The saved conversation could not be read intact/,
  );
});

test("embedded images survive native handoff and duplicate event metadata", async () => {
  const root = await createTempDir("amble-handoff-embedded-", { cleanup: "manual" });
  roots.push(root);
  const rollout = path.join(root, "owned-rollout.jsonl");
  const url = "data:image/png;base64,cGl4ZWxz";
  await writeFile(
    rollout,
    [
      {
        type: "response_item",
        payload: {
          type: "message",
          role: "user",
          content: [
            { type: "input_text", text: "Original screenshot" },
            { type: "input_image", image_url: url },
          ],
        },
      },
      {
        type: "event_msg",
        payload: { type: "user_message", images: [url], local_images: ["not-to-be-read"] },
      },
      {
        type: "response_item",
        payload: {
          type: "function_call",
          name: "functions.view_image",
          arguments: "not-to-be-executed",
        },
      },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n"),
  );
  await expect(assertCodexAccountRolloutTransferable(rollout)).resolves.toEqual([
    { url, context: "Original screenshot" },
  ]);
});

test("handoff bounds an oversized message without changing the saved history", () => {
  const text = "Original beginning. " + "x".repeat(8 * 1024 * 1024 + 1) + " Original end.";
  const history: CodexAccountHistoryEntry[] = [{ item: { type: "user_message", text } }];
  const instructions = codexAccountHistoryInstructions(history)!;
  const body = instructions
    .split("<amble_account_conversation_history>\n")[1]
    .split("\n</amble_account_conversation_history>")[0];
  expect(body.length).toBeLessThanOrEqual(100_000);
  expect(body).toContain("[Earlier chat history omitted]");
  expect(body).toContain("Original beginning.");
  expect(body).toContain("[Message truncated]");
  expect(body).toContain("Original end.");
  expect(instructions.length).toBeLessThan(101_000);
  expect(history[0]!.item).toEqual({ type: "user_message", text });
});

test("handoff summarizes large completed tool output and preserves the current request", () => {
  const history: CodexAccountHistoryEntry[] = [
    { item: { type: "user_message", text: "Old request " + "x".repeat(150_000) } },
    { item: { type: "compaction", status: "completed" } },
    {
      item: {
        type: "tool_call",
        callId: "completed-check",
        name: "shell",
        status: "completed",
        error: null,
        detail: {
          type: "shell",
          command: "run-check",
          output: "RAW_OUTPUT_NOT_FOR_REINSERTION" + "x".repeat(1_000_000),
          exitCode: 0,
        },
      },
    },
    { item: { type: "assistant_message", text: "The check passed; review is pending." } },
    { item: { type: "user_message", text: "Continue the review without rerunning the check." } },
  ];
  const instructions = codexAccountHistoryInstructions(history)!;
  expect(instructions.length).toBeLessThan(101_000);
  expect(instructions).not.toContain("RAW_OUTPUT_NOT_FOR_REINSERTION");
  expect(instructions).toContain("The check passed; review is pending.");
  expect(instructions).toContain("Continue the review without rerunning the check.");
  expect(history).toHaveLength(5);
});

test("native handoff inspects rollouts above 32 MiB through their final record", async () => {
  const root = await createTempDir("amble-handoff-large-", { cleanup: "manual" });
  roots.push(root);
  const rollout = path.join(root, "owned-rollout.jsonl");
  const record = JSON.stringify({ payload: { type: "message", content: "x".repeat(1024 * 1024) } });
  const contents = (record + "\n").repeat(33);
  await writeFile(rollout, contents);
  await expect(assertCodexAccountRolloutTransferable(rollout)).resolves.toEqual([]);
  await writeFile(rollout, contents + JSON.stringify({ payload: { type: "input_image" } }) + "\n");
  await expect(assertCodexAccountRolloutTransferable(rollout)).rejects.toThrow("historical images");
});

test("retained images and timeline attachments deduplicate across account switches", () => {
  const url = "data:image/png;base64,cGl4ZWxz";
  const images = codexAccountHistoryImages(
    [
      {
        item: {
          type: "user_message",
          text: "Original",
          images: [{ data: "cGl4ZWxz", mimeType: "image/png" }],
        },
      },
    ],
    [{ url }, { url }],
  );
  expect(images).toEqual([{ url }]);
  expect(codexAccountHistoryImageItems(images)).toMatchObject([
    { role: "user", content: [{ type: "input_text" }, { type: "input_image", image_url: url }] },
  ]);
  expect(() => codexAccountHistoryImages([], [{ url: "https://private.invalid/image" }])).toThrow(
    "historical images",
  );
  expect(() =>
    codexAccountHistoryImages(
      [],
      [{ url, context: 42 } as unknown as { url: string; context: string }],
    ),
  ).toThrow("historical images");
});

test("event-only missing images fail without reading historical file paths", async () => {
  const root = await createTempDir("amble-handoff-missing-", { cleanup: "manual" });
  roots.push(root);
  const rollout = path.join(root, "owned-rollout.jsonl");
  await writeFile(
    rollout,
    JSON.stringify({
      type: "event_msg",
      payload: { type: "user_message", local_images: ["private-file"] },
    }),
  );
  await expect(assertCodexAccountRolloutTransferable(rollout)).rejects.toThrow("historical images");
});

test.each([
  {
    type: "function_call_output",
    output: [{ type: "input_image", image_url: "data:image/png;base64,cGl4ZWxz" }],
  },
  {
    type: "mcp_tool_call",
    result: { content: [{ type: "image", mimeType: "image/png", data: "cGl4ZWxz" }] },
  },
  { type: "image_generation_call", result: "cGl4ZWxz" },
])("tool image content is retained ($type)", async (payload) => {
  const root = await createTempDir("amble-handoff-tool-image-", { cleanup: "manual" });
  roots.push(root);
  const rollout = path.join(root, "owned-rollout.jsonl");
  await writeFile(rollout, JSON.stringify({ type: "response_item", payload }));
  await expect(assertCodexAccountRolloutTransferable(rollout)).resolves.toEqual([
    { url: "data:image/png;base64,cGl4ZWxz" },
  ]);
});
