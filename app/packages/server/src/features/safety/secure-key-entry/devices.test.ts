// Who may answer a key card, and whose messages may lead to one. Uses the real session
// authorization with the real per-device toggles.
import { mkdirSync, readFileSync, realpathSync, existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import { OWNER_PERMISSIONS, SessionAuthorization } from "../../../server/authorization/index.js";
import type { DeviceToggle } from "../../../server/authorization/index.js";
import type { PaseoToolResult } from "../../../server/agent/tools/types.js";
import { createSecureKeyEntry, mayEnterKeys, noteMessageSender } from "./host.js";
import { SecureKeyEntry, type SecureKeyPromptManager } from "./service.js";
import { registerSecureKeyTool } from "./tool.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const CANARY = "sk-device-CANARY-91ab";
let root: string;
let cards: Map<string, AgentPermissionRequest>;
let manager: SecureKeyPromptManager;
let service: SecureKeyEntry;

beforeEach(() => {
  root = realpathSync(createTempDirSync("amble-key-devices-", { cleanup: "manual" }));
  cards = new Map();
  manager = {
    getAgent: () => ({ provider: "codex" as never, pendingPermissions: cards }),
    async publishSitePrompt(_agent, request) {
      cards.set(request.id, request);
    },
    async resolveSitePrompt(_agent, id) {
      cards.delete(id);
    },
  };
  service = new SecureKeyEntry({ manager, isProtected: () => false });
});
afterEach(() => removeTempDirSync(root));

const limited = (...toggles: DeviceToggle[]) =>
  new SessionAuthorization([], false, undefined, () => new Set(toggles));
const full = () => new SessionAuthorization(OWNER_PERMISSIONS);

const may = (authorization: SessionAuthorization, roots: string[] = [root], isPerson = true) =>
  mayEnterKeys({ authorization, isPerson, roots: async () => roots });

const submit: AgentPermissionResponse = {
  behavior: "allow",
  selectedActionId: "submit",
  updatedInput: { values: { KEY: CANARY } },
};
const dismiss: AgentPermissionResponse = { behavior: "deny", selectedActionId: "dismiss" };

async function raise() {
  const result = service.request({ agentId: "a1", cwd: root, path: ".env", names: ["KEY"] });
  for (let i = 0; cards.size === 0 && i < 200; i += 1)
    await new Promise((resolve) => setTimeout(resolve, 10));
  const id = [...cards.keys()][0];
  if (!id) throw new Error("no card");
  return { id, result };
}

describe("who can answer a key card", () => {
  const refused: Array<[string, SessionAuthorization]> = [
    ["read chats", limited("chats.read")],
    ["read and send chats", limited("chats.read", "chats.send")],
    ["send chats and read files", limited("chats.read", "chats.send", "files.read")],
    ["no toggles", limited()],
    ["a read-only principal", new SessionAuthorization(["workspace.read"])],
  ];

  test.each(refused)("%s: cannot submit", async (_name, authorization) => {
    const { id } = await raise();
    const answer = await service.respond("a1", id, submit, {
      person: true,
      mayEnterKeys: may(authorization),
    });
    expect(answer?.behavior).toBe("deny");
    expect(JSON.stringify(answer)).not.toContain(CANARY);
    expect(existsSync(path.join(root, ".env"))).toBe(false);
    expect(cards.has(id)).toBe(true);
  });

  test.each(refused)("%s: cannot dismiss it either", async (_name, authorization) => {
    const { id } = await raise();
    await service.respond("a1", id, dismiss, { person: true, mayEnterKeys: may(authorization) });
    expect(cards.has(id)).toBe(true);
  });

  test.each<[string, SessionAuthorization]>([
    ["owner", full()],
    [
      "send chats and write files",
      limited("chats.read", "chats.send", "files.read", "files.write"),
    ],
    ["send chats and terminal", limited("chats.read", "chats.send", "terminal")],
  ])("%s: can submit", async (_name, authorization) => {
    const { id, result } = await raise();
    await service.respond("a1", id, submit, { person: true, mayEnterKeys: may(authorization) });
    expect(await result).toEqual({ status: "saved", path: ".env", names: ["KEY"] });
    expect(readFileSync(path.join(root, ".env"), "utf8")).toBe(`KEY='${CANARY}'\n`);
  });

  test("file access only reaches folders that are registered projects", async () => {
    const elsewhere = path.join(root, "elsewhere");
    mkdirSync(elsewhere);
    const { id } = await raise();
    await service.respond("a1", id, submit, {
      person: true,
      mayEnterKeys: may(limited("chats.read", "chats.send", "files.read", "files.write"), [
        elsewhere,
      ]),
    });
    expect(existsSync(path.join(root, ".env"))).toBe(false);
  });

  test("an answer that is not from a person, or comes from a plugin, is refused", async () => {
    const { id } = await raise();
    await service.respond("a1", id, submit, { owner: true, mayEnterKeys: may(full()) });
    await service.respond("a1", id, submit, { person: true, mayEnterKeys: may(full(), [], false) });
    await service.respond("a1", id, submit, { person: true });
    expect(existsSync(path.join(root, ".env"))).toBe(false);
    expect(cards.has(id)).toBe(true);
  });

  test("in a shared chat only the owner can answer", async () => {
    const { id, result } = await raise();
    const card = cards.get(id)!;
    card.metadata = { ...card.metadata, workspaceShare: true };
    await service.respond("a1", id, submit, { person: true, mayEnterKeys: may(full()) });
    expect(cards.has(id)).toBe(true);
    await service.respond("a1", id, submit, {
      owner: true,
      person: true,
      mayEnterKeys: may(full()),
    });
    expect((await result).status).toBe("saved");
  });

  test("an answer addressed through another chat does nothing", async () => {
    const { id } = await raise();
    await service.respond("a2", id, submit, { person: true, mayEnterKeys: may(full()) });
    expect(existsSync(path.join(root, ".env"))).toBe(false);
    expect(cards.has(id)).toBe(true);
  });
});

describe("answers", () => {
  const owner = () => ({ owner: true, person: true, mayEnterKeys: may(full()) });

  test("ids that are not key requests are left to their owners", async () => {
    expect(await service.respond("a1", "toolu_123", submit, owner())).toBeNull();
  });

  test.each<[string, AgentPermissionResponse]>([
    ["a bare Allow (notification button, older app)", { behavior: "allow" }],
    ["a missing name", { ...submit, updatedInput: { values: {} } }],
    ["an extra name", { ...submit, updatedInput: { values: { KEY: CANARY, PATH: "x" } } }],
    ["a newline", { ...submit, updatedInput: { values: { KEY: `${CANARY}\nPATH=x` } } }],
    ["a non-string", { ...submit, updatedInput: { values: { KEY: { nested: CANARY } } } }],
  ])("%s writes nothing, echoes nothing and leaves the card up", async (_name, response) => {
    const { id } = await raise();
    const answer = await service.respond("a1", id, response, owner());
    expect(JSON.stringify(answer)).not.toContain(CANARY);
    expect(existsSync(path.join(root, ".env"))).toBe(false);
    expect(cards.has(id)).toBe(true);
  });

  test("an exception while checking the device is swallowed, not surfaced", async () => {
    const { id, result } = await raise();
    const answer = await service.respond("a1", id, submit, {
      person: true,
      mayEnterKeys: () => Promise.reject(new Error(`broke on ${CANARY}`)),
    });
    expect(JSON.stringify([answer, await result])).not.toContain(CANARY);
  });

  test("an unanswered card expires", async () => {
    service = new SecureKeyEntry({ manager, isProtected: () => false, ttlMs: 20 });
    const result = service.request({ agentId: "a1", cwd: root, path: ".env", names: ["KEY"] });
    expect(await result).toEqual({ status: "expired" });
    expect(cards.size).toBe(0);
  });

  test("stopping the agent's call closes the card", async () => {
    const controller = new AbortController();
    const result = service.request({
      agentId: "a1",
      cwd: root,
      path: ".env",
      names: ["KEY"],
      signal: controller.signal,
    });
    for (let i = 0; cards.size === 0 && i < 200; i += 1)
      await new Promise((resolve) => setTimeout(resolve, 10));
    controller.abort();
    expect(await result).toEqual({ status: "cancelled" });
  });

  test.each([[[]], [["A B"]], [["A", "A"]], [["1KEY"]], [["A=B"]]])(
    "names %j never raise a card",
    async (names) => {
      expect(await service.request({ agentId: "a1", cwd: root, path: ".env", names })).toEqual({
        status: "failed",
        reason: "invalid_names",
      });
    },
  );
});

describe("who can cause a key card", () => {
  function tool(labels: Record<string, Record<string, string>> = {}, guest = false) {
    const host = createSecureKeyEntry({ manager, paseoHome: path.join(root, "amble-home") });
    let run!: (input: unknown) => Promise<PaseoToolResult>;
    const asked: string[] = [];
    registerSecureKeyTool({
      registerTool: (_name, _config, handler) => {
        run = (input) => handler(input, {});
      },
      service: {
        startedByLimitedDevice: (id) => host.startedByLimitedDevice(id),
        async request(input) {
          asked.push(input.agentId);
          return { status: "dismissed" };
        },
      },
      agents: {
        getAgent: (id) => ({ labels: labels[id] ?? {} }),
        isGuestTurn: () => guest,
      },
      resolveCallerAgent: () => ({ id: "child", cwd: root }),
    });
    return { asked, call: () => run({ names: ["KEY"] }) };
  }
  const note = (authorization: SessionAuthorization, id = "child", fromAgent = false) =>
    noteMessageSender(manager, id, { authorization, fromAgent });

  test("a chat a send-only device messaged cannot raise one", async () => {
    const t = tool();
    note(limited("chats.read", "chats.send"));
    expect((await t.call()).structuredContent).toEqual({
      ok: false,
      status: "failed",
      reason: "device_not_allowed",
    });
    expect(t.asked).toEqual([]);
  });

  test("nor can a subagent of that chat", async () => {
    const t = tool({ child: { [PARENT_AGENT_ID_LABEL]: "parent" } });
    note(limited("chats.read", "chats.send"), "parent");
    await t.call();
    expect(t.asked).toEqual([]);
  });

  test("another agent's message does not lift it; a person with write access does", async () => {
    const t = tool();
    note(limited("chats.read", "chats.send"));
    note(full(), "child", true);
    await t.call();
    expect(t.asked).toEqual([]);
    note(full());
    await t.call();
    expect(t.asked).toEqual(["child"]);
  });

  test("claiming to be an agent's message does not avoid the block", async () => {
    const t = tool();
    note(limited("chats.read", "chats.send"), "child", true);
    await t.call();
    expect(t.asked).toEqual([]);
  });

  test("a collaborator's turn in a shared chat cannot raise one", async () => {
    const t = tool({}, true);
    await t.call();
    expect(t.asked).toEqual([]);
  });
});
