import { expect, test, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import type { UploadedFileAttachment } from "@getpaseo/protocol/messages";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { createChordsBotHardening } from "./hardening.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";
import { createTempDirSync } from "../../../../test-utils/temp-dir.js";

const label = (dotId: string) => ({
  [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
    version: 1,
    dotId,
    name: dotId,
    instructions: "x",
    createdAt: 1,
  }),
});
const bots = [
  { agentId: "bot-a", labels: label("dot-a"), title: "A" },
  { agentId: "bot-b", labels: label("dot-b"), title: "B" },
  { agentId: "bot-c", labels: label("dot-c"), title: "C" },
  { agentId: "bot-coord", labels: label("coordinator-p1"), title: "Coordinator" },
  // Started from the Bots screen: an ordinary agent with no descriptor label.
  { agentId: "ui-coord", labels: {}, title: "Rimuru" },
  // Bot chats started from the Bots screen: no descriptor label, owned only by the Bots document.
  { agentId: "ui-scout", labels: {}, title: "Scout chat" },
  { agentId: "ui-stray", labels: {}, title: "Unlinked chat" },
];
interface Scope {
  callerAgentId?: string;
  agentSchemas: boolean;
  voiceOnly?: boolean;
}

function fixture(
  env: Record<string, string> = {},
  options: {
    failSend?: boolean;
    failNotice?: boolean;
    noNotice?: boolean;
    coordinatorScope?: (dotId: string) => Promise<ReadonlySet<string> | null>;
    /** Agents the owner's Bots document links to a Coordinator, by agent id. */
    coordinatorIds?: Record<string, string>;
    /** Bot the owner's Bots document links an unlabelled chat to, by agent id. */
    agentBots?: Record<string, string>;
    failAgentBotLookup?: boolean;
    /** Supplies the call-request label writer, which offers `request_call`. */
    callLabels?: Map<string, string | null>;
    /** The Bot this computer enrolled each conversation as, by agent id. */
    enrolled?: Record<string, string>;
    /** The Bot this computer's own `create_bot` published on each conversation, by agent id. */
    published?: Record<string, string>;
    onHandoffDelivered?: NonNullable<
      Parameters<typeof createChordsBotHardening>[0]["onHandoffDelivered"]
    >;
  } = {},
) {
  let currentRun: (agentId: string) => string = () => "run-1";
  const raised: string[] = [];
  const sent: string[] = [];
  const sentAttachments: Array<readonly UploadedFileAttachment[]> = [];
  const paseoHome = createTempDirSync("chords-hardening-", { cleanup: "manual" });
  const notices: {
    caller: string;
    child: string;
    accepted: boolean;
    rejected: boolean;
  }[] = [];
  const subscribeFinish = vi.fn(
    async ({ callerAgentId, childAgentId }: { callerAgentId: string; childAgentId: string }) => {
      if (options.failNotice) throw new Error("finish subscriptions unavailable");
      const record = {
        caller: callerAgentId,
        child: childAgentId,
        accepted: false,
        rejected: false,
      };
      notices.push(record);
      return {
        accept: () => {
          record.accepted = true;
        },
        reject: async () => {
          record.rejected = true;
        },
      };
    },
  );
  const hardening = createChordsBotHardening({
    paseoHome,
    env,
    readIsolationPreference: async () => undefined,
    provisionHostWorkspace: async ({ botId }) => ({ workspaceId: `ws-${botId}` }),
    isWebAccessOn: () => true,
    authorize: async () => true,
    coordinatorHandoffScope: options.coordinatorScope,
    coordinatorDotId: async (agentId) => options.coordinatorIds?.[agentId] ?? null,
    enrolledDotId: async (agentId) => options.enrolled?.[agentId] ?? null,
    publishedDotId: async (agentId) => options.published?.[agentId] ?? null,
    botIdOfAgent: async (agentId) => {
      if (options.failAgentBotLookup) throw new Error("Bots document unreadable");
      return options.agentBots?.[agentId] ?? null;
    },
    onHandoffDelivered: options.onHandoffDelivered,
    listBots: async () => bots,
    resolveConversation: async (id) => ({ conversationId: id, ownerVisible: true }),
    raiseNeedsInput: async (request) => {
      raised.push(request.question);
    },
    currentRunId: (id) => currentRun(id),
    sendPrompt: async ({ prompt, attachments }) => {
      if (options.failSend) throw new Error("dispatch failed");
      sent.push(prompt);
      sentAttachments.push(attachments ?? []);
    },
    ...(options.noNotice ? {} : { subscribeFinish }),
    announce: async () => {},
    ...(options.callLabels
      ? {
          writeCallRequestLabel: async (conversationId: string, value: string | null) => {
            options.callLabels?.set(conversationId, value);
          },
        }
      : {}),
    log: () => {},
  });
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: vi.fn(async () => {}),
    publish: async () => {},
    candidates: async () => ({
      agents: bots.map((bot) => Object.assign({ status: "idle", provider: "codex" }, bot)),
    }),
    escalation: hardening.escalation,
    callRequest: hardening.callRequest,
    handoff: hardening.handoff,
    ...(options.coordinatorIds
      ? {
          coordinator: {
            identify: async (agentId: string) => {
              const dotId = options.coordinatorIds?.[agentId];
              return dotId ? { dotId, projectId: dotId.slice("coordinator-".length) } : null;
            },
            scope: async () => null,
            tools: {
              readDocument: async () => ({ bots: [], spaces: [], projects: [], chats: [] }),
              agents: async () => [],
            },
          },
        }
      : {}),
  } as unknown as BotsAgentToolsPort;
  const register = (scope: Scope) => {
    const tools = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope(scope, port, (name, config, handler) => {
      tools.set(name, { name, ...config, handler });
    });
    return tools;
  };
  return {
    hardening,
    raised,
    sent,
    sentAttachments,
    paseoHome,
    notices,
    subscribeFinish,
    register,
    setRun: (next: (agentId: string) => string) => void (currentRun = next),
  };
}

test("ask_person and handoff register with the bot tools and inherit the voice-only exclusion", () => {
  const f = fixture();
  expect([...f.register({ callerAgentId: "bot-a", agentSchemas: true }).keys()]).toEqual([
    "create_bot",
    "list_bots",
    "offer_check_in",
    "suggest_instructions",
    "suggest_setup_change",
    "show_bar_chart",
    "show_line_chart",
    "show_pie_chart",
    "show_progress",
    "show_table",
    "show_record",
    "show_metrics",
    "show_checklist",
    "show_notice",
    "show_quote",
    "show_choices",
    "show_review",
    "show_form",
    "show_places",
    "show_page",
    "show_image",
    "show_activity_report",
    "ask_person",
    "handoff_to_bot",
  ]);
  expect([
    ...f.register({ callerAgentId: "bot-a", agentSchemas: true, voiceOnly: true }).keys(),
  ]).toEqual([]);
});

test("request_call is offered only with a label writer and labels only the Bot's own chat", async () => {
  const callLabels = new Map<string, string | null>();
  const created = { "bot-a": "dot-a" };
  const f = fixture({}, { callLabels, enrolled: created, published: created });
  const tools = f.register({ callerAgentId: "bot-a", agentSchemas: true });
  expect([...tools.keys()]).toContain("request_call");
  const result = await tools.get("request_call")!.handler({ reason: "Quick decision" }, {});
  expect(result.structuredContent).toMatchObject({ outcome: "ringing" });
  expect([...callLabels.keys()]).toEqual(["bot-a"]);
  expect(callLabels.get("bot-a")).toMatch(/^1:[0-9a-f-]{36}:\d+$/);
  const other = f.register({ callerAgentId: "not-a-bot", agentSchemas: true });
  await expect(other.get("request_call")!.handler({ reason: "Hi" }, {})).rejects.toThrow(
    "BOT_AGENT_SETUP_DENIED",
  );
  expect([
    ...fixture().register({ callerAgentId: "bot-a", agentSchemas: true }).keys(),
  ]).not.toContain("request_call");
});

interface Evidence {
  enrolled?: Record<string, string>;
  published?: Record<string, string>;
  coordinatorIds?: Record<string, string>;
}

// An agent created before the host-only label filter can still carry a real Bot's descriptor, and
// the Owner's app can enroll it later, so enrollment alone proves nothing.
test.each<[string, string, Evidence]>([
  ["a descriptor this computer never enrolled", "bot-a", { published: { "bot-a": "dot-a" } }],
  [
    "a descriptor enrolled as another Bot",
    "bot-a",
    { enrolled: { "bot-a": "dot-b" }, published: { "bot-a": "dot-a" } },
  ],
  [
    "an enrolled descriptor chat this computer never created",
    "bot-a",
    { enrolled: { "bot-a": "dot-a" } },
  ],
  [
    "an enrolled descriptor chat created as a different Bot",
    "bot-a",
    { enrolled: { "bot-a": "dot-a" }, published: { "bot-a": "dot-b" } },
  ],
  [
    "a forged Coordinator descriptor",
    "bot-coord",
    { coordinatorIds: { "bot-coord": "coordinator-p1" } },
  ],
  [
    "an unlabelled chat that is not a Coordinator",
    "ui-scout",
    { enrolled: { "ui-scout": "dot-a" } },
  ],
])("request_call refuses %s", async (_name, agentId, evidence) => {
  const callLabels = new Map<string, string | null>();
  const f = fixture({}, { callLabels, ...evidence });
  const outcome = await f.hardening.callRequest!.requestCall(agentId, { reason: "Ring" });
  expect(outcome).toEqual({ outcome: "call_refused", code: "CALL_REQUEST_DENIED" });
  expect(callLabels.size).toBe(0);
});

test.each<[string, string, Evidence]>([
  [
    "a Bot this computer created and enrolled",
    "bot-a",
    { enrolled: { "bot-a": "dot-a" }, published: { "bot-a": "dot-a" } },
  ],
  ["a known Coordinator chat", "ui-coord", { coordinatorIds: { "ui-coord": "coordinator-p1" } }],
])("request_call rings for %s", async (_name, agentId, evidence) => {
  const callLabels = new Map<string, string | null>();
  const f = fixture({}, { callLabels, ...evidence });
  const outcome = await f.hardening.callRequest!.requestCall(agentId, { reason: "Ring" });
  expect(outcome).toMatchObject({ outcome: "ringing" });
  expect([...callLabels.keys()]).toEqual([agentId]);
});

test("ask_person raises a needs-input notice only for a Chords bot caller", async () => {
  const f = fixture();
  const tools = f.register({ callerAgentId: "bot-a", agentSchemas: true });
  const result = await tools.get("ask_person")!.handler({ question: "Which one?" }, {});
  expect(result.structuredContent).toMatchObject({ outcome: "escalated", conversationId: "bot-a" });
  expect(f.raised).toEqual(["Which one?"]);
  const other = f.register({ callerAgentId: "not-a-bot", agentSchemas: true });
  await expect(other.get("ask_person")!.handler({ question: "Hi" }, {})).rejects.toThrow(
    "BOT_AGENT_SETUP_DENIED",
  );
});

test("handoff delivers within host caps and refuses past the per-run cap", async () => {
  const f = fixture();
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  const ok = await handoff.handler({ targetAgentId: "bot-b", task: "Summarize" }, {});
  expect(ok.structuredContent).toMatchObject({
    outcome: "handed_off",
    depth: 1,
    delivery: { replyConversationId: "bot-b" },
  });
  expect(f.sent[0]).toContain("Task: Summarize");
  await handoff.handler({ targetAgentId: "bot-b", task: "Two" }, {});
  await handoff.handler({ targetAgentId: "bot-b", task: "Three" }, {});
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "Four" }, {})).rejects.toThrow(
    "BOT_HANDOFF_RUN_CAP_EXCEEDED",
  );
});

test("handoff carries Bot-supplied files into the addressed conversation", async () => {
  const f = fixture();
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  const png = Buffer.from("iVBORw0KGgo=", "base64");
  const result = await handoff.handler(
    {
      targetAgentId: "bot-b",
      task: "Review the attached report and screenshot",
      attachments: [
        {
          fileName: "report.md",
          mimeType: "text/markdown",
          content: "# Report\nAll good.",
        },
        {
          fileName: "screen shot.png",
          mimeType: "image/png",
          encoding: "base64",
          content: png.toString("base64"),
        },
      ],
    },
    {},
  );
  expect(result.structuredContent).toMatchObject({ outcome: "handed_off" });
  expect(f.sent[0]).toContain("Attachments: report.md, screen shot.png");
  const files = f.sentAttachments[0]!;
  expect(files).toHaveLength(2);
  expect(files[0]).toMatchObject({
    type: "uploaded_file",
    fileName: "report.md",
    mimeType: "text/markdown",
    size: 18,
  });
  expect(files[1]).toMatchObject({
    type: "uploaded_file",
    role: "image",
    fileName: "screen shot.png",
    mimeType: "image/png",
    size: png.byteLength,
  });
  for (const file of files) {
    expect(file.path.startsWith(path.join(f.paseoHome, "uploads"))).toBe(true);
    expect(existsSync(file.path)).toBe(true);
  }
  expect(readFileSync(files[0]!.path, "utf8")).toBe("# Report\nAll good.");
  expect(readFileSync(files[1]!.path).equals(png)).toBe(true);
});

test("handoff refuses an unsupported or invalid attachment without sending or counting a hop", async () => {
  const f = fixture();
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  await expect(
    handoff.handler(
      {
        targetAgentId: "bot-b",
        task: "Take this",
        attachments: [{ fileName: "script.svg", mimeType: "image/svg+xml", content: "<svg/>" }],
      },
      {},
    ),
  ).rejects.toThrow("BOT_HANDOFF_ATTACHMENT_REJECTED");
  await expect(
    handoff.handler(
      {
        targetAgentId: "bot-b",
        task: "Take this",
        attachments: [
          {
            fileName: "bad.bin",
            mimeType: "text/plain",
            encoding: "base64",
            content: "not base64!",
          },
        ],
      },
      {},
    ),
  ).rejects.toThrow("BOT_HANDOFF_ATTACHMENT_REJECTED");
  expect(f.sent).toEqual([]);
  // Nothing was delivered, so the allowed hop was not consumed and a valid retry succeeds.
  const ok = await handoff.handler(
    {
      targetAgentId: "bot-b",
      task: "Take this",
      attachments: [{ fileName: "notes.txt", mimeType: "text/plain", content: "ok" }],
    },
    {},
  );
  expect(ok.structuredContent).toMatchObject({ outcome: "handed_off" });
  expect(f.sent).toHaveLength(1);
});

test("BOT_HANDOFF_MAX_DEPTH=0 disables handoff", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_DEPTH: "0" });
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_DISABLED",
  );
});

test("a delivered handoff starts one completion notice for the asking bot", async () => {
  const f = fixture();
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  await handoff.handler({ targetAgentId: "bot-b", task: "Summarize" }, {});
  expect(f.subscribeFinish).toHaveBeenCalledTimes(1);
  expect(f.notices).toEqual([{ caller: "bot-a", child: "bot-b", accepted: true, rejected: false }]);
});

test("a refused handoff drops its completion notice", async () => {
  const f = fixture({}, { failSend: true });
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_DELIVERY_FAILED",
  );
  expect(f.notices).toEqual([{ caller: "bot-a", child: "bot-b", accepted: false, rejected: true }]);
});

test("a notice failure never turns a delivered handoff into an error", async () => {
  const f = fixture({}, { failNotice: true });
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  const result = await handoff.handler({ targetAgentId: "bot-b", task: "x" }, {});
  expect(result.structuredContent).toMatchObject({
    outcome: "handed_off",
    delivery: { replyConversationId: "bot-b" },
  });
  expect(f.sent[0]).toContain("Task: x");
  expect(f.notices).toEqual([]);
});

test("placement falls back to the host truthfully and never blocks", async () => {
  const f = fixture();
  const result = await f.hardening.placement.ensure({ botId: "dot-a", hostWorkspaceHint: "A" });
  expect(result).toMatchObject({
    ok: true,
    placement: { backend: "host", workspaceId: "ws-dot-a", isolated: false },
  });
  if (result.ok) expect(result.placement.fallbacks[0]).toMatchObject({ reason: "NO_ENTITLEMENT" });
});

test("the handoff depth is stamped before delivery and only the addressed bot's next run sees it", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_DEPTH: "2" });
  let runId = "run-a";
  f.setRun((id) => (id === "bot-a" ? runId : "run-b"));
  const asBotA = f.register({ callerAgentId: "bot-a", agentSchemas: true });
  const asBotB = f.register({ callerAgentId: "bot-b", agentSchemas: true });
  await asBotA.get("handoff_to_bot")!.handler({ targetAgentId: "bot-b", task: "x" }, {});
  // Bot B's handoff in the handed-off run is hop 2 of 2; a third hop would exceed the depth.
  const second = await asBotB
    .get("handoff_to_bot")!
    .handler({ targetAgentId: "bot-c", task: "y" }, {});
  expect(second.structuredContent).toMatchObject({ depth: 2 });
  runId = "run-a2";
  f.setRun((id) => (id === "bot-b" ? "run-b-later" : runId));
  // A later, unrelated run of bot B starts again at depth 0.
  const later = await asBotB
    .get("handoff_to_bot")!
    .handler({ targetAgentId: "bot-c", task: "z" }, {});
  expect(later.structuredContent).toMatchObject({ depth: 1 });
});

test("a bot that was asked cannot hand the work back to the bot that asked it", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_DEPTH: "3" });
  f.setRun((id) => `run-${id}`);
  const asBotA = f.register({ callerAgentId: "bot-a", agentSchemas: true });
  const asBotB = f.register({ callerAgentId: "bot-b", agentSchemas: true });
  await asBotA.get("handoff_to_bot")!.handler({ targetAgentId: "bot-b", task: "x" }, {});
  await expect(
    asBotB.get("handoff_to_bot")!.handler({ targetAgentId: "bot-a", task: "back to you" }, {}),
  ).rejects.toThrow("BOT_HANDOFF_REPLY_TO_ASKER");
  // Another bot is still fine, and the refusal sent nothing.
  expect(f.sent).toHaveLength(1);
  await asBotB.get("handoff_to_bot")!.handler({ targetAgentId: "bot-c", task: "help" }, {});
  expect(f.sent).toHaveLength(2);
});

test("a completion notice starting a new run does not give the exchange a fresh budget", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_CHAIN: "3" });
  const asBotA = f.register({ callerAgentId: "bot-a", agentSchemas: true });
  const handoff = asBotA.get("handoff_to_bot")!;
  // Each handoff is in a different run of bot A, as when B's finish notice wakes A again. The
  // per-run cap and depth never see more than one hop, so only the chain can stop this.
  for (const n of [1, 2, 3]) {
    f.setRun(() => `run-a-${n}`);
    await handoff.handler({ targetAgentId: "bot-b", task: `step ${n}` }, {});
  }
  f.setRun(() => "run-a-4");
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "step 4" }, {})).rejects.toThrow(
    "BOT_HANDOFF_CHAIN_EXCEEDED",
  );
  expect(f.sent).toHaveLength(3);
});

test("the same request repeated in a later run is refused as a duplicate", async () => {
  const f = fixture();
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  f.setRun(() => "run-a-1");
  await handoff.handler({ targetAgentId: "bot-b", task: "Summarize the report" }, {});
  f.setRun(() => "run-a-2");
  await expect(
    handoff.handler({ targetAgentId: "bot-b", task: "Summarize  the report" }, {}),
  ).rejects.toThrow("BOT_HANDOFF_DUPLICATE");
});

test("hops by the addressed bot count toward the same exchange as its asker's", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_DEPTH: "3", BOT_HANDOFF_MAX_CHAIN: "2" });
  f.setRun((id) => `run-${id}`);
  const asBotA = f.register({ callerAgentId: "bot-a", agentSchemas: true });
  const asBotB = f.register({ callerAgentId: "bot-b", agentSchemas: true });
  await asBotA.get("handoff_to_bot")!.handler({ targetAgentId: "bot-b", task: "one" }, {});
  await asBotB.get("handoff_to_bot")!.handler({ targetAgentId: "bot-c", task: "two" }, {});
  // The exchange rooted at bot A has used its two hops; bot A's own next handoff is refused.
  f.setRun((id) => `later-${id}`);
  await expect(
    asBotA.get("handoff_to_bot")!.handler({ targetAgentId: "bot-b", task: "three" }, {}),
  ).rejects.toThrow("BOT_HANDOFF_CHAIN_EXCEEDED");
});

test("a failed delivery does not use up the exchange budget", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_CHAIN: "1" }, { failSend: true });
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_DELIVERY_FAILED",
  );
  // The same request is retried: it is neither a duplicate nor over the cap of one.
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_DELIVERY_FAILED",
  );
});

test("BOT_HANDOFF_MAX_CHAIN ignores junk and keeps the default", async () => {
  const f = fixture({ BOT_HANDOFF_MAX_CHAIN: "lots" });
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  for (const n of [1, 2, 3]) {
    f.setRun(() => `run-${n}`);
    await handoff.handler({ targetAgentId: "bot-b", task: `step ${n}` }, {});
  }
  expect(f.sent).toHaveLength(3);
});

test("an isolated placement with no launch workspace falls back to the host", async () => {
  const f = fixture();
  const workspace = await f.hardening.provisionLaunchWorkspace("dot-a", "A");
  expect(workspace).toEqual({ workspaceId: "ws-dot-a" });
});

const teammates = async (dotId: string) =>
  dotId.startsWith("coordinator-") ? new Set(["dot-b"]) : null;

test("a project Coordinator hands off to its teammates and is refused anyone else", async () => {
  const f = fixture({}, { coordinatorScope: teammates });
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  const ok = await handoff.handler({ targetAgentId: "bot-b", task: "Summarize" }, {});
  expect(ok).toBeTruthy();
  await expect(handoff.handler({ targetAgentId: "bot-c", task: "Summarize" }, {})).rejects.toThrow(
    "BOT_HANDOFF_TARGET_NOT_ALLOWED",
  );
});

test("an ordinary bot keeps its handoff allowlist when Coordinator scoping is on", async () => {
  const f = fixture({}, { coordinatorScope: teammates });
  const handoff = f.register({ callerAgentId: "bot-a", agentSchemas: true }).get("handoff_to_bot")!;
  expect(await handoff.handler({ targetAgentId: "bot-c", task: "Summarize" }, {})).toBeTruthy();
});

test("a Coordinator whose project cannot be read is refused every target", async () => {
  const f = fixture(
    {},
    {
      coordinatorScope: async () => {
        throw new Error("unreadable");
      },
    },
  );
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  await expect(handoff.handler({ targetAgentId: "bot-b", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_TARGET_NOT_ALLOWED",
  );
});

test("a Coordinator started from the Bots screen is a Bot caller known from the Bots document", async () => {
  const f = fixture(
    {},
    { coordinatorScope: teammates, coordinatorIds: { "ui-coord": "coordinator-p1" } },
  );
  const tools = f.register({ callerAgentId: "ui-coord", agentSchemas: true });
  const handoff = tools.get("handoff_to_bot")!;
  expect(await handoff.handler({ targetAgentId: "bot-b", task: "Summarize" }, {})).toBeTruthy();
  await expect(handoff.handler({ targetAgentId: "bot-c", task: "Summarize" }, {})).rejects.toThrow(
    "BOT_HANDOFF_TARGET_NOT_ALLOWED",
  );
  const result = await tools.get("ask_person")!.handler({ question: "Which one?" }, {});
  expect(result.structuredContent).toMatchObject({
    outcome: "escalated",
    conversationId: "ui-coord",
  });
});

test("an agent the Bots document does not link to a Coordinator still cannot hand off", async () => {
  const f = fixture(
    {},
    { coordinatorScope: teammates, coordinatorIds: { "someone-else": "coordinator-p1" } },
  );
  const tools = f.register({ callerAgentId: "ui-coord", agentSchemas: true });
  await expect(
    tools.get("handoff_to_bot")!.handler({ targetAgentId: "bot-b", task: "x" }, {}),
  ).rejects.toThrow("BOT_AGENT_SETUP_DENIED");
  await expect(tools.get("ask_person")!.handler({ question: "Hi" }, {})).rejects.toThrow(
    "BOT_AGENT_SETUP_DENIED",
  );
});

const roomScope = async (dotId: string) =>
  dotId.startsWith("coordinator-") ? new Set(["dot-b", "dot-scout"]) : null;

test("a Coordinator hands off to a teammate's chat that the Bots document links but no label names", async () => {
  const f = fixture({}, { coordinatorScope: roomScope, agentBots: { "ui-scout": "dot-scout" } });
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  expect(
    await handoff.handler({ targetAgentId: "ui-scout", task: "List colors" }, {}),
  ).toBeTruthy();
  expect(f.sent).toHaveLength(1);
});

test("an unlabelled chat the Bots document does not link to any Bot is still refused", async () => {
  const f = fixture({}, { coordinatorScope: roomScope, agentBots: { "ui-scout": "dot-scout" } });
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  await expect(
    handoff.handler({ targetAgentId: "ui-stray", task: "List colors" }, {}),
  ).rejects.toThrow("BOT_HANDOFF_TARGET_NOT_ALLOWED");
});

test("a chat linked to a Bot outside the Coordinator's project is refused", async () => {
  const f = fixture(
    {},
    { coordinatorScope: roomScope, agentBots: { "ui-scout": "dot-elsewhere" } },
  );
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  await expect(
    handoff.handler({ targetAgentId: "ui-scout", task: "List colors" }, {}),
  ).rejects.toThrow("BOT_HANDOFF_TARGET_NOT_ALLOWED");
});

test("a Bots descriptor label wins over a conflicting document link", async () => {
  // bot-c is labelled dot-c, outside the project; the document must not move it into the room.
  const f = fixture({}, { coordinatorScope: roomScope, agentBots: { "bot-c": "dot-scout" } });
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  await expect(handoff.handler({ targetAgentId: "bot-c", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_TARGET_NOT_ALLOWED",
  );
});

test("an unreadable Bots document refuses unlabelled targets and keeps labelled ones", async () => {
  const f = fixture({}, { coordinatorScope: roomScope, failAgentBotLookup: true });
  const handoff = f
    .register({ callerAgentId: "bot-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  await expect(handoff.handler({ targetAgentId: "ui-scout", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_TARGET_NOT_ALLOWED",
  );
  expect(await handoff.handler({ targetAgentId: "bot-b", task: "x" }, {})).toBeTruthy();
});

test("a delivered handoff is reported to the tracker hook and a failing hook never fails it", async () => {
  const seen: unknown[] = [];
  const f = fixture(
    {},
    {
      coordinatorScope: teammates,
      coordinatorIds: { "ui-coord": "coordinator-p1" },
      onHandoffDelivered: async (input) => {
        seen.push(input);
      },
    },
  );
  const handoff = f
    .register({ callerAgentId: "ui-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  const ok = await handoff.handler({ targetAgentId: "bot-b", task: "Summarize the doc" }, {});
  expect(ok).toBeTruthy();
  expect(seen).toEqual([
    {
      askerAgentId: "ui-coord",
      targetAgentId: "bot-b",
      assignmentId: expect.stringMatching(/^handoff-/),
      task: "Summarize the doc",
    },
  ]);
  const failing = fixture(
    {},
    {
      coordinatorScope: teammates,
      coordinatorIds: { "ui-coord": "coordinator-p1" },
      onHandoffDelivered: async () => {
        throw new Error("tracker unavailable");
      },
    },
  );
  const again = failing
    .register({ callerAgentId: "ui-coord", agentSchemas: true })
    .get("handoff_to_bot")!;
  expect(await again.handler({ targetAgentId: "bot-b", task: "x" }, {})).toBeTruthy();
  // A refused handoff never reaches the hook.
  await expect(handoff.handler({ targetAgentId: "bot-c", task: "x" }, {})).rejects.toThrow(
    "BOT_HANDOFF_TARGET_NOT_ALLOWED",
  );
  expect(seen).toHaveLength(1);
});
