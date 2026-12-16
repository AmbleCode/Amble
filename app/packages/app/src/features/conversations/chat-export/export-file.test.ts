import { describe, expect, it } from "vitest";
import { chatExportJson, chatExportName } from "./export-file";
import type { ChatExportEntry } from "./history";

describe("chatExportName", () => {
  // The cases Hermes Conduit tests for its own export name.
  it.each([
    ["Fix the login bug", "abc", "Fix the login bug.json"],
    ['a/b: "c"?', "abc", "a b c.json"],
    ["  ...  ", "20261202_abcdef12", "Chat 20261202.json"],
    ["", "", "Chat export.json"],
    ["con", "abc", "con chat.json"],
    ["COM1", "abc", "COM1 chat.json"],
    ["con.txt", "abc", "con chat.txt.json"],
    ["Console notes", "abc", "Console notes.json"],
  ])("%j -> %s", (title, id, name) => {
    expect(chatExportName(title, id)).toBe(name);
  });
});

const session = {
  id: "agent-1",
  title: "Fix login",
  provider: "claude",
  model: "opus",
  cwd: "/work/app",
  createdAt: "2026-12-15T10:00:00Z",
};
function messages(...items: ChatExportEntry["item"][]) {
  const entries = items.map((item, index) => ({
    item,
    seqStart: index,
    seqEnd: index,
    timestamp: "2026-12-15T10:00:01Z",
  }));
  return JSON.parse(chatExportJson(session, entries)).messages;
}
const timestamp = Date.parse("2026-12-15T10:00:01Z") / 1000;

describe("chatExportJson", () => {
  it("is the chat's row with its messages, pretty printed", () => {
    const text = chatExportJson(session, []);
    expect(text).toContain('\n  "messages": []');
    expect(JSON.parse(text)).toEqual({
      id: "agent-1",
      source: "claude",
      model: "opus",
      title: "Fix login",
      cwd: "/work/app",
      started_at: Date.parse(session.createdAt) / 1000,
      message_count: 0,
      messages: [],
    });
  });

  it("keeps messages in order with their roles and text as written", () => {
    expect(
      messages(
        { type: "user_message", text: "Why does `login` fail?" },
        { type: "reasoning", text: "check the cookie" },
        { type: "assistant_message", text: "Because:\n\n```ts\nreturn;\n```" },
      ),
    ).toEqual([
      { role: "user", content: "Why does `login` fail?", timestamp },
      { role: "assistant", content: null, reasoning: "check the cookie", timestamp },
      { role: "assistant", content: "Because:\n\n```ts\nreturn;\n```", timestamp },
    ]);
  });

  it("includes tool calls with their input, output and error", () => {
    const detail = { type: "shell", command: "npm test", output: "1 failed" } as const;
    expect(
      messages({
        type: "tool_call",
        callId: "c1",
        name: "Bash",
        status: "failed",
        error: "exit 1",
        detail,
      }),
    ).toEqual([
      {
        role: "tool",
        tool_call_id: "c1",
        tool_name: "Bash",
        content: detail,
        status: "failed",
        error: "exit 1",
        timestamp,
      },
    ]);
  });

  it("includes images, attachments and the count of attachments no longer stored", () => {
    const attachment = { type: "text", mimeType: "text/plain", text: "stack trace" };
    expect(
      messages({
        type: "user_message",
        text: "see",
        images: [{ mimeType: "image/png", data: "iVBORw0KGgo=" }],
        attachments: [attachment],
        removedAttachmentCount: 2,
      } as ChatExportEntry["item"]),
    ).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "see" },
          { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } },
        ],
        attachments: [attachment],
        removed_attachment_count: 2,
        timestamp,
      },
    ]);
  });

  it("keeps tasks, errors and notices as system rows", () => {
    expect(
      messages(
        { type: "todo", items: [{ text: "write test", completed: true }] },
        { type: "error", message: "lost connection" },
        { type: "notification", level: "info", message: "model changed" },
      ),
    ).toEqual([
      {
        role: "system",
        kind: "todo",
        content: { items: [{ text: "write test", completed: true }] },
        timestamp,
      },
      { role: "system", kind: "error", content: { message: "lost connection" }, timestamp },
      {
        role: "system",
        kind: "notification",
        content: { level: "info", message: "model changed" },
        timestamp,
      },
    ]);
  });
});
