import { describe, expect, it, vi } from "vitest";
import type { BrowserAutomationResult } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BotsComputerTarget } from "@getpaseo/protocol/bot-computer";
import { BotsComputerService } from "./service.js";
import { BotsComputerError } from "./contracts.js";
import type {
  BotsComputerAccess,
  BotsComputerPolicyEvent,
  BotsComputerPorts,
  BotsComputerState,
} from "./contracts.js";
import { createBotsComputerPolicyHost } from "../computer-policy/service.js";
import type { ComputerPolicy } from "../computer-policy/evaluator.js";
import { OwnerApprovalService } from "../owner-approvals/index.js";
import { createBotsOwnerApprovalsRpc } from "../owner-approvals/rpc.js";
import { BotsComputerStandingAnswers } from "../computer-policy/standing.js";

const browserId = "11111111-1111-4111-8111-111111111111";
const target: BotsComputerTarget = {
  serverId: "host",
  agentId: "agent",
  dotId: "dot",
  workspaceId: "workspace",
};
const policyOf = (
  extra: Partial<ComputerPolicy> & Pick<ComputerPolicy, "rules">,
): ComputerPolicy => ({
  revision: 1,
  ...extra,
});

function fixture(
  initialPolicy: ComputerPolicy | null,
  options: {
    snapshot?: string;
    standing?: import("../computer-policy/standing.js").BotsComputerStandingAnswers;
    asksKind?: (kind: string) => Promise<boolean>;
  } = {},
) {
  let state: BotsComputerState | null = null;
  let policy = initialPolicy;
  /** What the tab really shows after the next navigate/click (redirects, scripts). */
  let tabUrl = "about:blank";
  let landOnNavigate: ((requested: string) => string) | null = null;
  let landOnClick: string | null = null;
  const sent: string[] = [];
  const events: BotsComputerPolicyEvent[] = [];
  const ref = "@e1";
  const broker: BotsComputerPorts["broker"] = {
    execute: vi.fn(async ({ command }) => {
      sent.push(command.command);
      let result: BrowserAutomationResult;
      if (command.command === "list_tabs")
        result = {
          command: "list_tabs",
          tabs: [
            {
              browserId,
              workspaceId: "workspace",
              url: tabUrl,
              title: "t",
              isActive: true,
              isLoading: false,
            },
          ],
        };
      else if (command.command === "snapshot")
        result = {
          command: "snapshot",
          browserId,
          workspaceId: "workspace",
          url: tabUrl,
          title: "t",
          snapshot: options.snapshot ?? `- button "Go" [ref=${ref}]`,
          format: "aria-yaml",
          truncated: false,
          stats: { nodeCount: 1, refCount: 1, textLength: 10 },
        };
      else if (command.command === "navigate") {
        tabUrl = landOnNavigate ? landOnNavigate(command.args.url) : command.args.url;
        // The native result reports the requested URL, not where redirects ended.
        result = { command: "navigate", browserId, url: command.args.url };
      } else if (command.command === "click") {
        if (landOnClick) tabUrl = landOnClick;
        result = { command: "click", browserId, ref: command.args.ref };
      } else if (command.command === "fill")
        result = { command: "fill", browserId, ref: command.args.ref };
      else if (command.command === "keypress")
        result = { command: "keypress", browserId, key: command.args.key };
      else if (command.command === "scroll")
        result = { command: "scroll", browserId, deltaX: 0, deltaY: command.args.deltaY };
      else
        result = {
          command: "screenshot",
          browserId,
          mimeType: "image/png",
          dataBase64: "cG5n",
          width: 1,
          height: 1,
        };
      return { requestId: "native", ok: true as const, result };
    }),
  };
  const store = {
    get: async () => policy,
    set: async (_id: string, next: Omit<ComputerPolicy, "revision">) => {
      policy = { ...next, revision: (policy?.revision ?? 0) + 1 };
      return policy;
    },
  };
  // The host stages previews through the approval service that owns its appliers.
  let ownerApprovals: OwnerApprovalService;
  const wired = createBotsComputerPolicyHost({
    store,
    approvals: { prepare: (input) => ownerApprovals.prepare(input) },
    standing: options.standing,
    asksKind: options.asksKind,
    audit: async (event) => {
      events.push(event);
    },
  });
  ownerApprovals = new OwnerApprovalService({
    appliers: {
      resume_runtime: { currentStamp: async () => "x", apply: async () => {} },
      grant_computer: { currentStamp: async () => "x", apply: async () => {} },
      grant_space: { currentStamp: async () => "x", apply: async () => {} },
      ...wired.appliers,
    },
  });
  const owner: BotsComputerAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
  };
  const agent: BotsComputerAccess = { ...owner, actor: "agent", agentId: "agent" };
  const service = new BotsComputerService({
    serverId: "host",
    broker,
    browserEnabled: () => true,
    scope: async () => ({ dotId: "dot", bindingRevision: 1, workspaceId: "workspace", cwd: "/w" }),
    persistence: {
      load: async () => structuredClone(state),
      save: async (_owner, value) => {
        state = structuredClone(value);
      },
    },
    beginOperation: async () => ({
      revision: 1,
      signal: new AbortController().signal,
      assertCurrent: async () => {},
      release: vi.fn(),
    }),
    policy: wired.port,
  });
  const run = async (action: Parameters<BotsComputerService["action"]>[2]) =>
    service.action(agent, target, action);
  const snapshotId = async () => (await run({ action: "snapshot" })).snapshotId!;
  const code = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return "ok";
    } catch (error) {
      return error instanceof BotsComputerError ? error.code : String(error);
    }
  };
  return {
    service,
    owner,
    agent,
    broker,
    sent,
    events,
    run,
    snapshotId,
    code,
    ownerApprovals,
    host: wired,
    state: () => state!,
    grant: () =>
      service.request(owner, { ...target, action: "grant", browserId, expectedRevision: 0 }),
    setPolicy: (next: ComputerPolicy | null) => {
      policy = next;
    },
    setTab: (url: string) => {
      tabUrl = url;
    },
    redirect: (fn: ((requested: string) => string) | null) => {
      landOnNavigate = fn;
    },
    clickLands: (url: string | null) => {
      landOnClick = url;
    },
    getTab: () => tabUrl,
  };
}

describe("computer policy enforcement (host side)", () => {
  it("changes nothing when the bot has no policy", async () => {
    const f = fixture(null);
    await f.grant();
    await expect(
      f.run({ action: "navigate", url: "https://anything.example/" }),
    ).resolves.toBeTruthy();
    expect(f.events).toEqual([]);
  });

  it("blocks a denied navigation before the browser is touched and journals and audits it", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "*.evil.com" }] }),
    );
    await f.grant();
    f.sent.length = 0;
    const error = await f
      .run({ action: "navigate", url: "https://login.evil.com/x?token=SECRET" })
      .catch((e) => e as BotsComputerError);
    expect(error).toBeInstanceOf(BotsComputerError);
    expect((error as BotsComputerError).code).toBe("BOT_COMPUTER_POLICY_DENIED");
    expect((error as BotsComputerError).detail).toEqual({
      kind: "navigate",
      phase: "request",
      host: "login.evil.com",
      ruleIndex: 0,
      reason: "rule",
    });
    expect(JSON.stringify((error as BotsComputerError).detail)).not.toContain("SECRET");
    // Only the read-only tab check ran; no navigation was sent.
    expect(f.sent).not.toContain("navigate");
    expect(f.getTab()).toBe("about:blank");
    expect(f.events).toHaveLength(1);
    expect(f.events[0]).toMatchObject({
      agentId: "agent",
      kind: "navigate",
      phase: "request",
      code: "BOT_COMPUTER_POLICY_DENIED",
      host: "login.evil.com",
      ruleIndex: 0,
    });
    const journal = f.state().journal.filter((entry) => entry.action === "navigate");
    expect(journal.at(-1)).toMatchObject({ status: "failed", actor: "agent" });
    expect(JSON.stringify(f.state())).not.toMatch(/evil|SECRET/);
  });

  it("allows navigation that no rule denies", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.com" }] }),
    );
    await f.grant();
    const result = await f.run({ action: "navigate", url: "https://good.com/" });
    expect(result.result.command).toBe("navigate");
    expect(f.events).toEqual([]);
  });

  it("holds an allow-list default to allowed hosts only", async () => {
    const f = fixture(
      policyOf({
        rules: [{ effect: "allow", kinds: ["navigate"], pattern: "docs.good.com" }],
        defaultEffect: "deny",
      }),
    );
    await f.grant();
    expect(await f.code(f.run({ action: "navigate", url: "https://docs.good.com/" }))).toBe("ok");
    // A default-effect refusal is answered from the chat (ADR-0250), not a hard refusal.
    expect(await f.code(f.run({ action: "navigate", url: "https://good.com/" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
  });

  it("blocks a server redirect to a denied host and never returns the page", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.com" }] }),
    );
    await f.grant();
    f.redirect(() => "https://evil.com/landing");
    const error = await f
      .run({ action: "navigate", url: "https://good.com/redirector" })
      .catch((e) => e as BotsComputerError);
    expect((error as BotsComputerError).code).toBe("BOT_COMPUTER_EGRESS_BLOCKED");
    expect((error as BotsComputerError).detail).toMatchObject({
      phase: "result",
      host: "evil.com",
    });
    expect(f.events[0]).toMatchObject({ phase: "result", code: "BOT_COMPUTER_EGRESS_BLOCKED" });
    // The next observation of that page is refused too: it is inert until the agent leaves it.
    expect(await f.code(f.run({ action: "snapshot" }))).toBe("BOT_COMPUTER_EGRESS_BLOCKED");
    expect(await f.code(f.run({ action: "screenshot" }))).toBe("BOT_COMPUTER_EGRESS_BLOCKED");
    // Leaving it is still allowed.
    f.redirect(null);
    expect(await f.code(f.run({ action: "navigate", url: "https://good.com/" }))).toBe("ok");
    expect(await f.code(f.run({ action: "snapshot" }))).toBe("ok");
  });

  it("blocks a click that navigates the tab to a denied host", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.com" }] }),
    );
    await f.grant();
    await f.run({ action: "navigate", url: "https://good.com/" });
    const id = await f.snapshotId();
    f.clickLands("https://evil.com/");
    expect(await f.code(f.run({ action: "click", snapshotId: id, ref: "@e1" }))).toBe(
      "BOT_COMPUTER_EGRESS_BLOCKED",
    );
  });

  it("judges the URL the tab is on, not only the one the agent names", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.com" }] }),
    );
    await f.grant();
    f.setTab("https://evil.com/");
    expect(await f.code(f.run({ action: "snapshot" }))).toBe("BOT_COMPUTER_EGRESS_BLOCKED");
    expect(
      await f.code(
        f.run({ action: "scroll", snapshotId: "00000000-0000-4000-8000-000000000000", deltaY: 1 }),
      ),
    ).toBe("BOT_COMPUTER_EGRESS_BLOCKED");
  });

  it("applies interact rules to click/type/key on the current page's host", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["interact"], pattern: "forms.example.com" }] }),
    );
    await f.grant();
    await f.run({ action: "navigate", url: "https://forms.example.com/" });
    const id = await f.snapshotId();
    expect(await f.code(f.run({ action: "type", snapshotId: id, ref: "@e1", text: "hi" }))).toBe(
      "BOT_COMPUTER_POLICY_DENIED",
    );
    // Reading the same page is not interaction.
    expect(await f.code(f.run({ action: "snapshot" }))).toBe("ok");
  });

  it("treats a blank tab as having no egress", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.com" }] }),
    );
    await f.grant();
    expect(await f.code(f.run({ action: "snapshot" }))).toBe("ok");
  });

  it("fails closed when the stored policy cannot be read", async () => {
    const f = fixture(policyOf({ rules: [] }));
    await f.grant();
    const broken = new BotsComputerService({
      serverId: "host",
      broker: f.broker,
      browserEnabled: () => true,
      scope: async () => ({
        dotId: "dot",
        bindingRevision: 1,
        workspaceId: "workspace",
        cwd: "/w",
      }),
      persistence: {
        load: async () => structuredClone(f.state()),
        save: async () => {},
      },
      beginOperation: async () => ({
        revision: 1,
        signal: new AbortController().signal,
        assertCurrent: async () => {},
        release: vi.fn(),
      }),
      policy: {
        get: async () => {
          throw new Error("corrupt");
        },
        preview: async () => ({ approved: true }),
      },
    });
    expect(await f.code(broken.action(f.agent, target, { action: "snapshot" }))).toBe(
      "BOT_COMPUTER_POLICY_UNAVAILABLE",
    );
  });
});

describe("computer dry run", () => {
  const preview = policyOf({ rules: [], preview: true });

  it("holds a navigation for owner approval, with a redacted description, then runs it once", async () => {
    const f = fixture(preview);
    await f.grant();
    f.sent.length = 0;
    const error = (await f
      .run({ action: "navigate", url: "https://shop.example.com/cart?card=4111" })
      .catch((e) => e)) as BotsComputerError;
    expect(error.code).toBe("BOT_COMPUTER_APPROVAL_REQUIRED");
    expect(error.detail).toMatchObject({
      status: "awaiting_owner_approval",
      planned: { kind: "navigate", host: "shop.example.com", detail: "Open a page" },
    });
    expect(JSON.stringify(error.detail)).not.toMatch(/4111|cart/);
    expect(f.sent).not.toContain("navigate");
    const pending = await f.ownerApprovals.listPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      kind: "computer_action",
      targetBotId: "agent",
      summary: "Preview: Open a page on shop.example.com",
    });
    expect(JSON.stringify(pending[0])).not.toMatch(/4111|cart/);

    // Approve; the same action now runs exactly once.
    expect(await f.ownerApprovals.decide(pending[0]!.id, "approve")).toBe("approved");
    const ok = await f.run({ action: "navigate", url: "https://shop.example.com/cart?card=4111" });
    expect(ok.result.command).toBe("navigate");
    expect(
      await f.code(f.run({ action: "navigate", url: "https://shop.example.com/cart?card=4111" })),
    ).toBe("BOT_COMPUTER_APPROVAL_REQUIRED");
  });

  it("an approval covers only the exact action", async () => {
    const f = fixture(preview);
    await f.grant();
    await f.run({ action: "navigate", url: "https://a.example.com/" }).catch(() => undefined);
    const [row] = await f.ownerApprovals.listPending();
    await f.ownerApprovals.decide(row!.id, "approve");
    expect(await f.code(f.run({ action: "navigate", url: "https://b.example.com/" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
  });

  it("a declined preview never runs", async () => {
    const f = fixture(preview);
    await f.grant();
    await f.run({ action: "navigate", url: "https://a.example.com/" }).catch(() => undefined);
    const [row] = await f.ownerApprovals.listPending();
    await f.ownerApprovals.decide(row!.id, "decline");
    expect(await f.code(f.run({ action: "navigate", url: "https://a.example.com/" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
    expect(f.getTab()).toBe("about:blank");
  });

  it("describes typing without the text", async () => {
    const f = fixture(preview);
    await f.grant();
    f.setTab("https://forms.example.com/");
    const id = await f.snapshotId();
    const error = (await f
      .run({ action: "type", snapshotId: id, ref: "@e1", text: "hunter2-password" })
      .catch((e) => e)) as BotsComputerError;
    expect(error.code).toBe("BOT_COMPUTER_APPROVAL_REQUIRED");
    expect(error.detail).toMatchObject({
      planned: {
        kind: "interact",
        host: "forms.example.com",
        detail: "Type into a field (16 characters, text hidden)",
      },
    });
    expect(JSON.stringify(await f.ownerApprovals.listPending())).not.toContain("hunter2");
  });

  it("does not hold read-only observation", async () => {
    const f = fixture(preview);
    await f.grant();
    expect(await f.code(f.run({ action: "snapshot" }))).toBe("ok");
    expect(await f.ownerApprovals.listPending()).toEqual([]);
  });

  it("a denied action is blocked outright and never staged for approval", async () => {
    const f = fixture(
      policyOf({
        rules: [{ effect: "deny", kinds: ["navigate"], pattern: "evil.com" }],
        preview: true,
      }),
    );
    await f.grant();
    expect(await f.code(f.run({ action: "navigate", url: "https://evil.com/" }))).toBe(
      "BOT_COMPUTER_POLICY_DENIED",
    );
    expect(await f.ownerApprovals.listPending()).toEqual([]);
  });

  it("an approval goes stale when the policy changed after it was prepared", async () => {
    const f = fixture(preview);
    await f.grant();
    await f.run({ action: "navigate", url: "https://a.example.com/" }).catch(() => undefined);
    const [row] = await f.ownerApprovals.listPending();
    f.setPolicy({ ...preview, revision: 2 });
    await expect(f.ownerApprovals.decide(row!.id, "approve")).rejects.toMatchObject({
      code: "OWNER_APPROVAL_STALE",
    });
    expect(f.host.pendingOneShots()).toBe(0);
  });
});

describe("BASIC computer policy and the site approval card (ADR-0250)", () => {
  const sites = (f: ReturnType<typeof fixture>) => f.ownerApprovals.listPending();

  it("lets a Bot with no saved policy browse the public web and its own dev server", async () => {
    const f = fixture(null);
    await f.grant();
    expect(await f.code(f.run({ action: "navigate", url: "https://example.com/" }))).toBe("ok");
    expect(await f.code(f.run({ action: "navigate", url: "http://localhost:3000/" }))).toBe("ok");
    expect(f.events).toEqual([]);
  });

  it.each([
    // Cloud instance-metadata and account-credential endpoints, every form. Nothing overrides.
    "http://169.254.169.254/latest/meta-data/",
    "http://169.254.170.2/v2/credentials",
    "http://100.100.100.200/latest/meta-data/",
    "http://192.0.0.192/opc/v1/instance/",
    "http://[::ffff:169.254.169.254]/",
    "http://[64:ff9b::169.254.169.254]/",
    "http://[fd00:ec2::254]/",
    "http://metadata.google.internal/",
    "http://instance-data/",
    // The daemon's own API ports on loopback.
    "http://[::1]:6767/",
    "http://localhost:6767/",
    "http://2130706433:6767/",
    "http://[::ffff:127.0.0.1]:6767/",
  ])("never allows %s, whatever any rule or card says", async (url) => {
    const f = fixture(null);
    await f.grant();
    f.sent.length = 0;
    const error = (await f.run({ action: "navigate", url }).catch((e) => e)) as BotsComputerError;
    expect(error.code).toBe("BOT_ACTION_NEVER_ALLOWED");
    expect(f.sent).not.toContain("navigate");
    expect(await sites(f)).toHaveLength(0);
    expect(f.events[0]).toMatchObject({ code: "BOT_ACTION_NEVER_ALLOWED", reason: "default" });
  });

  it.each([
    // ADR-0250: refused by default, approvable through the Owner's site card.
    "http://192.168.1.20/",
    "http://10.1.2.3:8080/",
    "http://169.254.9.9/",
    "http://100.64.0.7/",
    "http://[fd00::1]/",
    "http://[::ffff:c0a8:101]/",
    "http://nas/",
    "http://printer.local/",
    "http://router.internal/",
    "http://nas.lan/",
    "http://device.localdomain/",
    "http://home.home.arpa/",
  ])("refuses %s and stages an owner card instead of running it", async (url) => {
    const f = fixture(null);
    await f.grant();
    f.sent.length = 0;
    const error = (await f.run({ action: "navigate", url }).catch((e) => e)) as BotsComputerError;
    expect(error.code).toBe("BOT_COMPUTER_APPROVAL_REQUIRED");
    expect(error.detail).toMatchObject({ status: "awaiting_owner_approval" });
    expect(f.sent).not.toContain("navigate");
    expect(await sites(f)).toHaveLength(1);
    expect(f.events[0]).toMatchObject({ code: "BOT_COMPUTER_POLICY_DENIED", reason: "default" });
  });

  it("an approved card allows one LAN site, and nothing else", async () => {
    const f = fixture(null);
    await f.grant();
    await f.run({ action: "navigate", url: "http://192.168.1.20/" }).catch(() => undefined);
    const [row] = await sites(f);
    expect(row).toMatchObject({ kind: "computer_site", targetBotId: "agent" });
    expect(row!.summary).toContain("192.168.1.20:80");
    expect(await f.ownerApprovals.decide(row!.id, "approve")).toBe("approved");
    expect(await f.code(f.run({ action: "navigate", url: "http://192.168.1.20/page" }))).toBe("ok");
    // The page the Bot is parked on can be used, and other LAN sites stay refused.
    f.setTab("http://192.168.1.20/page");
    const snapshotId = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId, ref: "@e1" }))).toBe("ok");
    expect(await f.code(f.run({ action: "navigate", url: "http://192.168.1.21/" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
    expect(await f.code(f.run({ action: "navigate", url: "http://192.168.1.20:8080/" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
  });

  it("a redirect from an approved LAN site to metadata is refused, and the card only lifted its own hop", async () => {
    const f = fixture(null);
    await f.grant();
    await f.run({ action: "navigate", url: "http://192.168.1.20/" }).catch(() => undefined);
    const [row] = await sites(f);
    expect(await f.ownerApprovals.decide(row!.id, "approve")).toBe("approved");
    f.redirect((requested) =>
      requested === "http://192.168.1.20/start"
        ? "http://169.254.169.254/latest/meta-data/"
        : requested,
    );
    expect(await f.code(f.run({ action: "navigate", url: "http://192.168.1.20/start" }))).toBe(
      "BOT_ACTION_NEVER_ALLOWED",
    );
    expect(f.getTab()).toBe("http://169.254.169.254/latest/meta-data/");
    // No site card was staged for the metadata target, and the LAN approval did not cover it.
    expect(await sites(f)).toHaveLength(0);
  });

  it("a declined card keeps the site refused", async () => {
    const f = fixture(null);
    await f.grant();
    await f.run({ action: "navigate", url: "http://nas/" }).catch(() => undefined);
    const [row] = await sites(f);
    expect(await f.ownerApprovals.decide(row!.id, "decline")).toBe("declined");
    expect(await f.code(f.run({ action: "navigate", url: "http://nas/" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
    expect(f.sent).not.toContain("navigate");
  });

  it("a card goes stale when the policy was saved after it was staged", async () => {
    const f = fixture(null);
    await f.grant();
    await f.run({ action: "navigate", url: "http://nas/" }).catch(() => undefined);
    const [row] = await sites(f);
    f.setPolicy(policyOf({ rules: [], revision: 2 }));
    await expect(f.ownerApprovals.decide(row!.id, "approve")).rejects.toMatchObject({
      code: "OWNER_APPROVAL_STALE",
    });
    expect(f.host.port.waived?.("agent", "nas:80")).toBe(false);
  });

  it("an expired approval no longer allows the site", async () => {
    let clock = 1_000;
    const approvals = {
      prepare: async (input: { payload: object }) => ({ id: "a", expiresAt: 0, ...input }),
    };
    const host = createBotsComputerPolicyHost({
      store: { get: async () => null, set: async () => policyOf({ rules: [] }) },
      approvals: approvals as never,
      now: () => clock,
    });
    await host.appliers.computer_site.apply({
      id: "a",
      kind: "computer_site",
      targetBotId: "agent",
      preparedBy: "agent",
      summary: "",
      payload: { site: "nas:80" },
      stamp: "computer-policy:0",
      createdAt: 0,
      expiresAt: 0,
    });
    expect(host.port.waived?.("agent", "nas:80")).toBe(true);
    clock += 31 * 60 * 1000;
    expect(host.port.waived?.("agent", "nas:80")).toBe(false);
  });

  it("never lifts an explicit deny rule through a card", async () => {
    const f = fixture(
      policyOf({ rules: [{ effect: "deny", kinds: ["navigate"], pattern: "10.0.0.5" }] }),
    );
    await f.grant();
    expect(await f.code(f.run({ action: "navigate", url: "http://10.0.0.5/" }))).toBe(
      "BOT_COMPUTER_POLICY_DENIED",
    );
    expect(await sites(f)).toEqual([]);
  });

  it("a saved policy replaces BASIC for a LAN address, as ADR-0250 built it", async () => {
    const f = fixture(policyOf({ rules: [] }));
    await f.grant();
    expect(await f.code(f.run({ action: "navigate", url: "http://192.168.1.20/" }))).toBe("ok");
  });

  it("a saved policy cannot widen the metadata floor", async () => {
    const f = fixture(
      policyOf({
        rules: [{ effect: "allow", kinds: ["navigate"], pattern: "169.254.169.254" }],
      }),
    );
    await f.grant();
    expect(await f.code(f.run({ action: "navigate", url: "http://169.254.169.254/" }))).toBe(
      "BOT_ACTION_NEVER_ALLOWED",
    );
    expect(await sites(f)).toEqual([]);
  });

  it("only the owner session can decide, and the card keeps the old wire kind", async () => {
    const f = fixture(null);
    await f.grant();
    await f.run({ action: "navigate", url: "http://nas/" }).catch(() => undefined);
    const rpc = createBotsOwnerApprovalsRpc(f.ownerApprovals);
    const listed = await rpc.execute({ ownerAllowed: () => true }, { action: "list" });
    expect(listed.approvals[0]).toMatchObject({ kind: "grant_computer", targetBotId: "agent" });
    await expect(
      rpc.execute(
        { ownerAllowed: () => false },
        { action: "decide", approvalId: listed.approvals[0]!.id, decision: "approve" },
      ),
    ).rejects.toThrow("BOT_OWNER_APPROVAL_DENIED");
    expect(f.host.port.waived?.("agent", "nas:80")).toBe(false);
    expect(await sites(f)).toHaveLength(1);
  });
});

describe("always-ask kinds and the credential hand-off (ADR-0160)", () => {
  it("holds a click on a Delete button even with the dry run off, with the three allows", async () => {
    const standing = new BotsComputerStandingAnswers(
      { load: async () => null, save: async () => {} },
      () => 1_000,
    );
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- button "Delete account" [ref=@e1]',
      standing,
    });
    await f.grant();
    const snapshotId = await f.snapshotId();
    const error = (await f
      .run({ action: "click", snapshotId, ref: "@e1" })
      .catch((e) => e)) as BotsComputerError;
    expect(error.code).toBe("BOT_COMPUTER_APPROVAL_REQUIRED");
    expect(error.detail).toMatchObject({
      status: "awaiting_owner_approval",
      actionKind: "delete",
      answers: ["once", "conversation", "always"],
    });
    const [row] = await f.ownerApprovals.listPending();
    expect(row).toMatchObject({
      actionKind: "delete",
      answers: ["once", "conversation", "always"],
      target: { host: null, detail: "click" },
    });
    expect(f.sent).not.toContain("click");
  });

  it("a pay button is always-ask and offers only Allow once", async () => {
    const f = fixture(policyOf({ rules: [] }), { snapshot: '- button "Buy now" [ref=@e1]' });
    await f.grant();
    const snapshotId = await f.snapshotId();
    const error = (await f
      .run({ action: "click", snapshotId, ref: "@e1" })
      .catch((e) => e)) as BotsComputerError;
    expect(error.detail).toMatchObject({ actionKind: "pay", answers: ["once"] });
  });

  it("typing into a password field is the Owner's hand-off, never a Bot action", async () => {
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- textbox "Password" [ref=@e1]',
    });
    await f.grant();
    const snapshotId = await f.snapshotId();
    const error = (await f
      .run({ action: "type", snapshotId, ref: "@e1", text: "hunter2" })
      .catch((e) => e)) as BotsComputerError;
    expect(error.code).toBe("BOT_ACTION_CREDENTIAL_HANDOFF");
    expect(error.detail).toMatchObject({
      status: "owner_must_do",
      actionKind: "credential_change",
    });
    expect(await f.ownerApprovals.listPending()).toEqual([]);
    expect(f.sent).not.toContain("fill");
  });

  it("an Owner standing answer skips the ask for the exact host, verb, kind and revision", async () => {
    let saved: unknown = null;
    const standing = new BotsComputerStandingAnswers(
      {
        load: async () => structuredClone(saved),
        save: async (value) => {
          saved = structuredClone(value);
        },
      },
      () => 1_000,
    );
    await standing.grant("conversation", {
      agentId: "agent",
      host: "192.168.1.20",
      verb: "click",
      kind: "delete",
      policyRevision: 1,
    });
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- button "Delete account" [ref=@e1]',
      standing,
    });
    await f.grant();
    f.setTab("http://192.168.1.20/");
    const snapshotId = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId, ref: "@e1" }))).toBe("ok");
    expect(f.sent).toContain("click");
    expect(await f.ownerApprovals.listPending()).toEqual([]);
  });

  it("a kind set to ask every time waits past a saved answer and offers only once", async () => {
    const standing = new BotsComputerStandingAnswers(
      { load: async () => null, save: async () => {} },
      () => 1_000,
    );
    await standing.grant("conversation", {
      agentId: "agent",
      host: "192.168.1.20",
      verb: "click",
      kind: "delete",
      policyRevision: 1,
    });
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- button "Delete account" [ref=@e1]',
      standing,
      asksKind: async (kind) => kind === "delete",
    });
    await f.grant();
    f.setTab("http://192.168.1.20/");
    const snapshotId = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId, ref: "@e1" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
    expect(f.sent).not.toContain("click");
    const [row] = await f.ownerApprovals.listPending();
    expect(row!.answers ?? ["once"]).toEqual(["once"]);
  });

  it("Everything else set to ask every time holds a click that would otherwise run", async () => {
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- button "Next" [ref=@e1]',
      asksKind: async (kind) => kind === "other",
    });
    await f.grant();
    f.setTab("https://a.example/");
    const snapshotId = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId, ref: "@e1" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
    expect(f.sent).not.toContain("click");
  });

  it("Allow for this conversation is kept by the Owner's decision and skips the next ask", async () => {
    const standing = new BotsComputerStandingAnswers(
      { load: async () => null, save: async () => {} },
      () => 1_000,
    );
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- button "Delete account" [ref=@e1]',
      standing,
    });
    await f.grant();
    f.setTab("http://192.168.1.20/");
    const first = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId: first, ref: "@e1" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
    const [row] = await f.ownerApprovals.listPending();
    expect(await f.ownerApprovals.decide(row!.id, "approve", "conversation")).toBe("approved");
    expect(
      await standing.matches({
        agentId: "agent",
        host: "192.168.1.20",
        verb: "click",
        kind: "delete",
        policyRevision: 1,
      }),
    ).toBe("conversation");
    const second = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId: second, ref: "@e1" }))).toBe("ok");
    expect(f.sent.filter((entry) => entry === "click").length).toBe(1);
  });

  it("a standing answer for another revision does not cover the action", async () => {
    const standing = new BotsComputerStandingAnswers(
      {
        load: async () => null,
        save: async () => {},
      },
      () => 1_000,
    );
    await standing.grant("conversation", {
      agentId: "agent",
      host: "example.com",
      verb: "click",
      kind: "delete",
      policyRevision: 0,
    });
    const f = fixture(policyOf({ rules: [] }), {
      snapshot: '- button "Delete account" [ref=@e1]',
      standing,
    });
    await f.grant();
    f.setTab("https://example.com/");
    const snapshotId = await f.snapshotId();
    expect(await f.code(f.run({ action: "click", snapshotId, ref: "@e1" }))).toBe(
      "BOT_COMPUTER_APPROVAL_REQUIRED",
    );
  });
});
