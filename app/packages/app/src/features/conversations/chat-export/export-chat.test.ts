import { describe, expect, it, vi } from "vitest";
import { exportChat, type ChatExportPorts } from "./export-chat";
import type { ChatExportClient } from "./history";

vi.mock("react-native", () => ({ Alert: { alert: vi.fn() } }));
vi.mock("@/constants/platform", () => ({ isNative: false }));
vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: vi.fn() }));
vi.mock("@/stores/session-store", () => ({ useSessionStore: { getState: vi.fn() } }));
vi.mock("@/features/file-previews/device-file-save", () => ({ saveFileToDevice: vi.fn() }));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));

const page = {
  agent: { title: "Fix the login bug", provider: "claude", model: "opus", createdAt: "then" },
  epoch: "e1",
  entries: [
    { seqStart: 1, seqEnd: 1, timestamp: "t", item: { type: "user_message", text: "hello" } },
  ],
  hasOlder: false,
  startCursor: null,
  error: null,
  gap: false,
  staleCursor: false,
  reset: false,
};
function ports(client: ChatExportClient | null) {
  return {
    client: vi.fn(() => client),
    save: vi.fn<ChatExportPorts["save"]>(async () => "browser" as const),
    tell: vi.fn(),
  };
}
const answering = (value: object) =>
  ({ fetchAgentTimeline: vi.fn(async () => value) }) as unknown as ChatExportClient;

describe("exportChat", () => {
  it("saves the chat as a JSON file named after it, from the row's computer", async () => {
    const p = ports(answering(page));
    await exportChat("a1", "mac-mini", p);
    expect(p.client).toHaveBeenCalledWith("a1", "mac-mini");
    expect(p.save).toHaveBeenCalledTimes(1);
    const [bytes, name, options] = p.save.mock.calls[0]!;
    expect(JSON.parse(new TextDecoder().decode(bytes)).messages[0].content).toBe("hello");
    expect(name).toBe("Fix the login bug.json");
    expect(options).toMatchObject({ mimeType: "application/json", unbounded: true });
    expect(p.tell).not.toHaveBeenCalled();
  });

  it("says nothing when the person cancels", async () => {
    const p = ports(answering(page));
    p.save.mockResolvedValueOnce(null);
    await exportChat("a1", undefined, p);
    expect(p.tell).not.toHaveBeenCalled();
  });

  it("tells a failure when the chat's computer is not connected", async () => {
    const p = ports(null);
    await exportChat("a1", undefined, p);
    expect(p.save).not.toHaveBeenCalled();
    expect(p.tell).toHaveBeenCalledWith("chatExport.failed");
  });

  it("says when the chat is gone", async () => {
    const p = ports(answering({ ...page, agent: null }));
    await exportChat("a1", undefined, p);
    expect(p.tell).toHaveBeenCalledWith("chatExport.gone");
  });

  it("tells a failed save, and can be tried again", async () => {
    const p = ports(answering(page));
    p.save.mockRejectedValueOnce(new Error("no share sheet"));
    await exportChat("a1", undefined, p);
    expect(p.tell).toHaveBeenCalledWith("chatExport.failed");
    await exportChat("a1", undefined, p);
    expect(p.save).toHaveBeenCalledTimes(2);
  });

  it("does not start a second export of the same chat while one is running", async () => {
    const p = ports(answering(page));
    await Promise.all([exportChat("a1", undefined, p), exportChat("a1", undefined, p)]);
    expect(p.save).toHaveBeenCalledTimes(1);
  });
});
