import { describe, expect, it, vi } from "vitest";
import { BotsPagesService } from "../pages/index.js";
import { createBotsComputerHost, createRecordedBotLookup } from "./index.js";
import { canonicalComputerObservation } from "./observation.js";

function fixture(options: { bound?: boolean; recorded?: string } = {}) {
  let pagesState: unknown = {
    version: 1,
    spaces: [],
    pages: [],
    bindings:
      options.bound === false
        ? []
        : [
            {
              agentId: "agent",
              dotId: "dot",
              spaceIds: [],
              defaultSpaceId: null,
              mode: "read",
              revision: 1,
            },
          ],
    reviews: [],
    receipts: [],
  };
  let authorized = true;
  const pages = new BotsPagesService({
    persistence: {
      load: async () => structuredClone(pagesState),
      save: async (_owner, value) => {
        pagesState = structuredClone(value);
      },
    },
  });
  const broker = { execute: vi.fn() };
  const diagnose = vi.fn();
  const recordedDotId = vi.fn(async () => options.recorded ?? null);
  const host = createBotsComputerHost({
    directory: "unused",
    serverId: "host",
    pages,
    authorizeAgent: async () => authorized,
    agentScope: async () => ({ workspaceId: "workspace", cwd: "/allowed" }),
    recordedDotId,
    diagnose,
    broker,
    browserEnabled: () => true,
    beginOperation: async () => ({
      revision: 1,
      signal: new AbortController().signal,
      assertCurrent: async () => undefined,
      release: () => undefined,
    }),
  });
  return {
    host,
    pages,
    broker,
    diagnose,
    recordedDotId,
    revoke: () => {
      authorized = false;
    },
  };
}
describe("Bot computer host composition", () => {
  it("projects canonical file/shell status without arguments, paths or output", () => {
    const event = canonicalComputerObservation(
      "agent",
      {
        type: "tool_call",
        callId: "call",
        name: "functions.exec_command",
        status: "completed",
        error: null,
        detail: {
          type: "shell",
          command: "SECRET_COMMAND",
          output: "SECRET_OUTPUT",
          cwd: "/private",
          exitCode: 1,
        },
      },
      1000,
    );
    expect(event).toEqual({
      agentId: "agent",
      callId: "call",
      action: "shell",
      status: "failed",
      at: 1000,
    });
    expect(JSON.stringify(event)).not.toMatch(/SECRET|private/);
    expect(
      canonicalComputerObservation("agent", { type: "assistant_message", text: "SECRET" }, 1000),
    ).toBeNull();
    expect(
      canonicalComputerObservation(
        "agent",
        {
          type: "tool_call",
          callId: "call",
          name: "totally_unrelated",
          status: "running",
          error: null,
          detail: { type: "unknown", input: {}, output: null },
        },
        1000,
      ),
    ).toBeNull();
  });
  it("resolves only the trusted canonical binding and workspace", async () => {
    const f = fixture();
    expect(await f.host.tools.resolve("agent")).toMatchObject({
      target: { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" },
    });
    expect(await f.host.tools.resolve("unbound")).toBeNull();
    f.host.service.dispose();
    f.pages.dispose();
  });
  it("revoked Bot callers never fall through to unrestricted raw browser tools", async () => {
    const f = fixture();
    f.revoke();
    expect(await f.host.tools.resolve("agent")).toBeNull();
    expect(
      await f.host.browserGuard.execute({
        agentId: "agent",
        command: { command: "list_tabs", args: {} },
      }),
    ).toMatchObject({ ok: false, error: { code: "browser_denied" } });
    expect(f.broker.execute).not.toHaveBeenCalled();
    f.host.service.dispose();
    f.pages.dispose();
  });
});

const ownerAccess = { ownerId: "owner", actor: "owner" as const, authorize: async () => true };

describe("the Owner's rules scope (Computer rules, BOT_COMPUTER_DENIED)", () => {
  it("accepts a recorded Bot chat that has no Pages binding", async () => {
    const f = fixture({ bound: false, recorded: "dot" });
    expect(await f.host.rulesScope(ownerAccess, "agent")).toEqual({
      dotId: "dot",
      workspaceId: "workspace",
    });
    f.host.service.dispose();
    f.pages.dispose();
  });

  it("prefers the Pages binding over any other record", async () => {
    const f = fixture({ recorded: "another-bot" });
    expect(await f.host.rulesScope(ownerAccess, "agent")).toMatchObject({ dotId: "dot" });
    expect(f.recordedDotId).not.toHaveBeenCalled();
    f.host.service.dispose();
    f.pages.dispose();
  });

  it("says not set up for a conversation this computer never recorded as a Bot's", async () => {
    const f = fixture({ bound: false });
    expect(await f.host.rulesScope(ownerAccess, "agent")).toBe("not_set_up");
    f.host.service.dispose();
    f.pages.dispose();
  });

  it("answers no agent and no revoked Owner, and reads no record for them", async () => {
    const f = fixture({ bound: false, recorded: "dot" });
    const agent = { ...ownerAccess, actor: "agent" as const, agentId: "agent" };
    expect(await f.host.rulesScope(agent, "agent")).toBeNull();
    const stale = { ...ownerAccess, authorize: async () => false };
    expect(await f.host.rulesScope(stale, "agent")).toBeNull();
    f.revoke();
    expect(await f.host.rulesScope(ownerAccess, "agent")).toBeNull();
    expect(f.recordedDotId).not.toHaveBeenCalled();
    f.host.service.dispose();
    f.pages.dispose();
  });

  it("treats a recorded but unbound chat as its Bot's, so status and grants work", async () => {
    const f = fixture({ bound: false, recorded: "dot" });
    const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
    expect(await f.host.tools.resolve("agent")).toMatchObject({ target });
    expect(await f.host.tools.isSpecialist("agent")).toBe(true);
    await expect(
      f.host.service.request(ownerAccess, { ...target, action: "status" }),
    ).resolves.toMatchObject({ target, grant: null });
    expect(f.diagnose).not.toHaveBeenCalled();
    f.host.service.dispose();
    f.pages.dispose();
  });

  it("still denies a chat that is neither bound nor recorded as a Bot's, and logs why", async () => {
    const f = fixture({ bound: false, recorded: null });
    const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
    expect(await f.host.tools.resolve("agent")).toBeNull();
    expect(await f.host.tools.isSpecialist("agent")).toBe(false);
    await expect(
      f.host.service.request(ownerAccess, { ...target, action: "status" }),
    ).rejects.toThrow("BOT_COMPUTER_DENIED");
    expect(f.diagnose).toHaveBeenCalledWith({
      code: "BOT_COMPUTER_DENIED",
      reason: "not_linked_to_this_computer",
      agentId: "agent",
    });
    expect(f.broker.execute).not.toHaveBeenCalled();
    f.host.service.dispose();
    f.pages.dispose();
  });
});

describe("the recorded Bot of a conversation", () => {
  it("is the runtime enrollment, else this computer's saved Bots chat, else nothing", async () => {
    const chat = (agentId: string, dotId: string, serverId: string) => ({
      draftId: agentId,
      dotId,
      serverId,
      agentId,
    });
    const lookup = createRecordedBotLookup({
      serverId: "host",
      enrolledDotId: async (id) => (id === "enrolled" ? "enrolled-bot" : null),
      document: async () =>
        ({
          chats: [chat("saved", "saved-bot", "host"), chat("elsewhere", "other-bot", "other-host")],
        }) as never,
    });
    expect(await lookup("enrolled")).toBe("enrolled-bot");
    expect(await lookup("saved")).toBe("saved-bot");
    expect(await lookup("elsewhere")).toBeNull();
    expect(await lookup("unknown")).toBeNull();
  });
});

describe("canonical computer observation with an underscore in the server name", () => {
  it("reads the tool after the last `__`, not after the first `_`", () => {
    const item = {
      type: "tool_call" as const,
      callId: "call",
      name: "mcp__claude_ai_files__read_file",
      status: "completed" as const,
      error: null,
      detail: { type: "unknown" as const, input: null, output: null },
    };
    expect(canonicalComputerObservation("agent", item, 1)?.action).toBe("files_read");
    expect(
      canonicalComputerObservation("agent", { ...item, name: "mcp__read_file_proxy__ping" }, 1),
    ).toBeNull();
  });
});
