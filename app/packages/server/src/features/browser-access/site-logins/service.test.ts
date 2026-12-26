import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type { BrowserToolsExecuteInput } from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { canonicalOrigin } from "./origin.js";
import { SiteLogins, type SiteLoginEvent } from "./service.js";
import { createSiteLoginStore } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const SECRET = "hunter2-very-secret";
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

const FORM = '- textbox "Email or username" [ref=@e1]\n- textbox "Password" [ref=@e2]';

function harness(
  options: {
    url?: string;
    snapshot?: string;
    loginSource?: NonNullable<ConstructorParameters<typeof SiteLogins>[0]["loginSource"]>;
    now?: () => number;
  } = {},
) {
  const home = createTempDirSync("amble-site-logins-", { cleanup: "manual" });
  dirs.push(home);
  const calls: BrowserToolsExecuteInput[] = [];
  const events: SiteLoginEvent[] = [];
  const state = {
    url: options.url ?? "https://crm.acme.com/login",
    snapshot: options.snapshot ?? FORM,
  };
  const broker = {
    async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
      calls.push(input);
      const c = input.command;
      if (c.command === "snapshot")
        return {
          requestId: "r",
          ok: true,
          result: {
            command: "snapshot",
            browserId: BROWSER_ID,
            url: state.url,
            snapshot: state.snapshot,
          },
        } as BrowserToolsResponsePayload;
      if (c.command === "evaluate") {
        // Stand-in for `input.type === "password"`: the page's real password fields.
        const line = state.snapshot.split("\n").find((l) => l.includes(`ref=${c.args.ref}]`)) ?? "";
        return {
          requestId: "r",
          ok: true,
          result: {
            command: "evaluate",
            browserId: BROWSER_ID,
            resultJson: /"(Password|Secret word)"/.test(line) ? "true" : "false",
            truncated: false,
          },
        } as BrowserToolsResponsePayload;
      }
      return {
        requestId: "r",
        ok: true,
        result: { command: c.command, browserId: BROWSER_ID, ref: "@e1" },
      } as BrowserToolsResponsePayload;
    },
  };
  const store = createSiteLoginStore(home);
  const service = new SiteLogins({
    broker,
    store,
    emit: (_a, e) => events.push(e),
    ...(options.loginSource ? { loginSource: options.loginSource } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  const context = { agentId: "agent-1", cwd: "/repo", browserId: BROWSER_ID };
  const fills = () =>
    calls
      .filter((c) => c.command.command === "fill")
      .map((c) => (c.command as { args: { ref: string; value: string } }).args);
  return { home, service, store, events, state, context, fills, calls };
}

describe("canonicalOrigin", () => {
  test("accepts https and bare hosts, rejects other schemes, credentials and remote http", () => {
    expect(canonicalOrigin("crm.acme.com")).toBe("https://crm.acme.com");
    expect(canonicalOrigin("https://crm.acme.com/login?x=1")).toBe("https://crm.acme.com");
    expect(canonicalOrigin("http://localhost:3000/a")).toBe("http://localhost:3000");
    expect(canonicalOrigin("http://crm.acme.com")).toBeNull();
    expect(canonicalOrigin("file:///etc/passwd")).toBeNull();
    expect(canonicalOrigin("https://user:pw@crm.acme.com")).toBeNull();
  });
});

describe("SiteLogins", () => {
  test("card submit fills the page, never returns the secret, then offers to remember", async () => {
    const h = harness();
    const pending = h.service.request({
      context: h.context,
      url: h.state.url,
      reason: "needs this",
    });
    await Promise.resolve();
    const requested = h.events[0]!;
    expect(requested).toMatchObject({ type: "requested", origin: "https://crm.acme.com" });
    const requestId = (requested as { requestId: string }).requestId;

    await h.service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET });
    const result = await pending;

    expect(result).toEqual({ status: "signed_in", origin: "https://crm.acme.com", source: "user" });
    expect(h.fills()).toEqual(
      [
        { browserId: BROWSER_ID, ref: "@e1", value: "a@b.co" },
        { browserId: BROWSER_ID, ref: "@e2", value: SECRET },
      ].map((f) => expect.objectContaining({ ref: f.ref, value: f.value })),
    );
    expect(JSON.stringify([result, h.events])).not.toContain(SECRET);
    expect(h.events.at(-1)).toMatchObject({ state: "signed_in", canRemember: true });
    // Nothing is stored until the person says yes.
    expect(h.store.list()).toEqual([]);
  });

  test("remember=yes stores encrypted and the next run signs in without asking", async () => {
    const h = harness();
    const first = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET });
    await first;

    expect(h.service.decideRemember("agent-1", requestId, true)).toBe(true);
    expect(h.service.list()).toEqual([
      expect.objectContaining({ origin: "https://crm.acme.com", username: "a@b.co" }),
    ]);
    const dir = path.join(h.home, "site-logins");
    for (const name of readdirSync(dir))
      expect(readFileSync(path.join(dir, name)).toString("latin1")).not.toContain(SECRET);

    h.events.length = 0;
    const second = await h.service.request({ context: h.context, url: h.state.url });
    expect(second).toEqual({
      status: "signed_in",
      origin: "https://crm.acme.com",
      source: "saved",
      identifierFilled: false,
    });
    expect(h.events).toEqual([]);
  });

  test("remembering an authenticator key stores it encrypted and uses it for later codes", async () => {
    const h = harness({
      now: () => 59_000,
    });
    const first = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET });
    await first;

    expect(
      h.service.decideRemember("agent-1", requestId, true, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"),
    ).toBe(true);
    expect(h.service.list()).toEqual([
      expect.objectContaining({ origin: "https://crm.acme.com", hasTotp: true }),
    ]);
    const dir = path.join(h.home, "site-logins");
    for (const name of readdirSync(dir))
      expect(readFileSync(path.join(dir, name)).toString("latin1")).not.toContain(
        "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      );

    h.events.length = 0;
    h.calls.length = 0;
    h.state.snapshot = '- textbox "Verification code" [ref=@e3]';
    const result = await h.service.requestCode({ context: h.context, url: h.state.url });
    expect(result).toEqual({
      status: "code_entered",
      origin: "https://crm.acme.com",
      via: "saved",
    });
    // RFC 6238 SHA-1 vector at 59 s, last six digits of 94287082.
    expect(h.fills()).toEqual([expect.objectContaining({ ref: "@e3", value: "287082" })]);
    expect(h.events).toEqual([]);
  });

  test("a malformed authenticator key saves nothing and keeps the remember offer", async () => {
    const h = harness();
    const first = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET });
    await first;

    expect(h.service.decideRemember("agent-1", requestId, true, "not a totp key")).toBe(false);
    expect(h.store.list()).toEqual([]);
    expect(h.service.decideRemember("agent-1", requestId, true)).toBe(true);
  });

  test("requestCode ignores a saved authenticator when ignoreSaved is set", async () => {
    const h = harness({ snapshot: '- textbox "Verification code" [ref=@e3]' });
    h.store.write("https://crm.acme.com", {
      username: "a@b.co",
      password: SECRET,
      totpSecret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
    });
    const pending = h.service.requestCode({
      context: h.context,
      url: h.state.url,
      ignoreSaved: true,
    });
    await Promise.resolve();
    expect(h.events[0]).toMatchObject({ type: "requested", kind: "code" });
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submitCode({ agentId: "agent-1", requestId, code: "111111" });
    await expect(pending).resolves.toEqual({
      status: "code_entered",
      origin: "https://crm.acme.com",
      via: "app",
    });
  });

  const managerLogin: NonNullable<Parameters<typeof harness>[0]>["loginSource"] = {
    fillFor: async (_origin, fill, approve) => {
      if (!(await approve({ manager: "bitwarden", itemName: "Acme CRM" }))) {
        return { filled: false };
      }
      return { filled: await fill({ username: "mgr@acme.com", password: SECRET }) };
    },
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const firstId = (events: SiteLoginEvent[]) => (events[0] as { requestId: string }).requestId;

  test("a password manager login is filled only after the person agrees to that use", async () => {
    const h = harness({ loginSource: managerLogin });
    for (const round of [1, 2]) {
      const pending = h.service.request({ context: h.context, url: h.state.url });
      await tick();
      const asked = h.events.at(-1) as { type: string; requestId: string };
      expect(asked).toMatchObject({
        type: "approval_requested",
        manager: "bitwarden",
        itemName: "Acme CRM",
        origin: "https://crm.acme.com",
      });
      expect(h.fills()).toHaveLength((round - 1) * 2);
      h.service.decideApproval("someone-else", asked.requestId, true);
      expect(h.fills()).toHaveLength((round - 1) * 2);
      h.service.decideApproval("agent-1", asked.requestId, true);
      const result = await pending;
      expect(result).toMatchObject({ status: "signed_in", source: "password_manager" });
      expect(JSON.stringify([result, h.events])).not.toContain(SECRET);
    }
  });

  test("declining the saved login shows the sign-in card and fills nothing", async () => {
    const h = harness({ loginSource: managerLogin });
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await tick();
    h.service.decideApproval("agent-1", firstId(h.events), false);
    await tick();
    expect(h.events.map((event) => event.type)).toEqual([
      "approval_requested",
      "approval_resolved",
      "requested",
    ]);
    h.service.cancel("agent-1", (h.events[2] as { requestId: string }).requestId);
    await pending;
    expect(h.fills()).toEqual([]);
  });

  test("closing the agent while asking ends the request without a second card", async () => {
    const h = harness({ loginSource: managerLogin });
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await tick();
    h.service.dispose("agent-1");
    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
    expect(h.events.map((event) => event.type)).toEqual([
      "approval_requested",
      "approval_resolved",
    ]);
    expect(h.fills()).toEqual([]);
  });

  test("a locked, empty or failing password manager falls back to asking the person", async () => {
    for (const loginSource of [
      { fillFor: async () => null },
      { fillFor: async () => ({ filled: false }) },
    ]) {
      const h = harness({ loginSource });
      const pending = h.service.request({ context: h.context, url: h.state.url });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(h.events[0]).toMatchObject({ type: "requested", origin: "https://crm.acme.com" });
      h.service.cancel("agent-1", (h.events[0] as { requestId: string }).requestId);
      await pending;
    }
  });

  test("ignoreSaved skips the password manager as well", async () => {
    let called = false;
    const h = harness({
      loginSource: {
        fillFor: async () => {
          called = true;
          return { filled: true };
        },
      },
    });
    const pending = h.service.request({ context: h.context, url: h.state.url, ignoreSaved: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    h.service.cancel("agent-1", (h.events[0] as { requestId: string }).requestId);
    await pending;
    expect(called).toBe(false);
  });

  test("remember=no or an unknown or foreign offer stores nothing", async () => {
    const h = harness();
    const first = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET });
    await first;
    expect(h.service.decideRemember("other-agent", requestId, true)).toBe(false);
    expect(h.service.decideRemember("agent-1", requestId, false)).toBe(false);
    expect(h.service.decideRemember("agent-1", requestId, true)).toBe(false);
    expect(h.service.list()).toEqual([]);
  });

  test("issued ids stay recognizable only for their agent, including after settling", async () => {
    const h = harness();
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    expect(h.service.isSiteLoginRequest("agent-1", requestId)).toBe(true);
    expect(h.service.isSiteLoginRequest("agent-1", `${requestId}:remember`)).toBe(true);
    expect(h.service.isSiteLoginRequest("agent-2", requestId)).toBe(false);
    expect(h.service.isSiteLoginRequest("agent-1", "not-issued")).toBe(false);
    h.service.dispose("agent-1");
    await pending;
    // Settled ids stay recognizable so a duplicate answer is never forwarded to the provider.
    expect(h.service.isSiteLoginRequest("agent-1", requestId)).toBe(true);
  });

  test("another agent cannot submit, cancel or redirect a request", async () => {
    const h = harness();
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submit({ agentId: "agent-2", requestId, username: "x", password: SECRET });
    h.service.cancel("agent-2", requestId);
    h.service.choosePage("agent-2", requestId);
    expect(h.fills()).toEqual([]);
    h.service.cancel("agent-1", requestId);
    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
  });

  test("a tab that moved to another origin is never filled", async () => {
    const h = harness();
    const pending = h.service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    h.state.url = "https://evil.example/login";
    await h.service.submit({ agentId: "agent-1", requestId, username: "a", password: SECRET });
    await expect(pending).resolves.toEqual({
      status: "failed",
      origin: "https://crm.acme.com",
      reason: "origin_mismatch",
    });
    expect(h.fills()).toEqual([]);
    expect(h.service.decideRemember("agent-1", requestId, true)).toBe(false);
  });

  test("a saved login for a different origin is not used", async () => {
    const h = harness();
    h.store.write("https://other.example", { username: "u", password: SECRET });
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    expect(h.events[0]).toMatchObject({ type: "requested", origin: "https://crm.acme.com" });
    expect(h.fills()).toEqual([]);
    h.service.dispose("agent-1");
    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
  });

  test("email-first forms fill the username, continue, then the password", async () => {
    const h = harness({ snapshot: '- textbox "Email" [ref=@e1]' });
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    const original = h.calls.length;
    const run = h.service.submit({
      agentId: "agent-1",
      requestId,
      username: "a@b.co",
      password: SECRET,
    });
    await Promise.resolve();
    h.state.snapshot = '- textbox "Password" [ref=@e2]';
    await run;
    await expect(pending).resolves.toMatchObject({ status: "signed_in" });
    expect(h.calls.length).toBeGreaterThan(original);
    expect(h.fills().map((f) => f.value)).toEqual(["a@b.co", SECRET]);
  });

  test("sign in on the page and dismissal report their state; forget removes a saved login", async () => {
    const h = harness();
    const a = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    h.service.choosePage("agent-1", (h.events[0] as { requestId: string }).requestId);
    await expect(a).resolves.toEqual({
      status: "user_signing_in_on_page",
      origin: "https://crm.acme.com",
    });
    h.store.write("https://crm.acme.com", { username: "u", password: SECRET });
    h.service.forget("https://crm.acme.com/anything");
    expect(h.store.read("https://crm.acme.com")).toBeNull();
  });

  test("no prompt surface reports unavailable instead of waiting", async () => {
    const h = harness();
    const service = new SiteLogins({
      broker: { execute: async () => ({}) as BrowserToolsResponsePayload },
      store: h.store,
      emit: () => undefined,
      hasPromptSurface: () => false,
    });
    await expect(service.request({ context: h.context, url: h.state.url })).resolves.toMatchObject({
      status: "failed",
      reason: "browser_unavailable",
    });
  });
});

describe("SiteLogins broker failures", () => {
  const leakyBroker = {
    async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
      const c = input.command;
      if (c.command === "fill")
        throw new Error(`renderer rejected value ${(c.args as { value: string }).value}`);
      return {
        requestId: "r",
        ok: true,
        result: {
          command: "snapshot",
          browserId: BROWSER_ID,
          url: "https://crm.acme.com/login",
          snapshot: FORM,
        },
      } as BrowserToolsResponsePayload;
    },
  };

  test("a throwing broker resolves the request as fill_failed without carrying its message", async () => {
    const h = harness();
    const events: SiteLoginEvent[] = [];
    const service = new SiteLogins({
      broker: leakyBroker,
      store: h.store,
      emit: (_a, e) => events.push(e),
    });
    const pending = service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (events[0] as { requestId: string }).requestId;

    await expect(
      service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET }),
    ).resolves.toBeUndefined();

    const result = await pending;
    expect(result).toEqual({
      status: "failed",
      origin: "https://crm.acme.com",
      reason: "fill_failed",
    });
    expect(JSON.stringify([result, events])).not.toContain(SECRET);
  });

  test("a throwing broker on a saved login falls back to asking and never rejects", async () => {
    const h = harness();
    h.store.write("https://crm.acme.com", { username: "u", password: SECRET });
    const events: SiteLoginEvent[] = [];
    const service = new SiteLogins({
      broker: leakyBroker,
      store: h.store,
      emit: (_a, e) => events.push(e),
    });
    const pending = service.request({ context: h.context, url: h.state.url });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(events[0]).toMatchObject({ type: "requested" });
    expect(JSON.stringify(events)).not.toContain(SECRET);
    service.dispose("agent-1");
    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
  });
});

describe("login form detection", () => {
  async function signIn(snapshot: string) {
    const h = harness({ snapshot });
    const pending = h.service.request({ context: h.context, url: h.state.url });
    await Promise.resolve();
    const requestId = (h.events[0] as { requestId: string }).requestId;
    await h.service.submit({ agentId: "agent-1", requestId, username: "a@b.co", password: SECRET });
    return { h, result: await pending };
  }

  test("a password field with an unhelpful label is found by the page's own input type", async () => {
    const { h, result } = await signIn(
      '- textbox "Email" [ref=@e1]\n- textbox "Secret word" [ref=@e2]\n- combobox "Country" [ref=@e3]',
    );
    expect(result).toMatchObject({ status: "signed_in" });
    expect(h.fills()).toEqual([
      expect.objectContaining({ ref: "@e1", value: "a@b.co" }),
      expect.objectContaining({ ref: "@e2", value: SECRET }),
    ]);
  });

  test("a field only named like a password is not trusted when the page says it is plain text", async () => {
    const { h, result } = await signIn('- textbox "Search password hints" [ref=@e1]');
    expect(result).toMatchObject({ status: "failed" });
    expect(h.fills().some((f) => f.value === SECRET)).toBe(false);
  });

  test("refs with extra attributes are read, and dropdowns and search boxes are never filled", async () => {
    const { h, result } = await signIn(
      '- searchbox "Search" [ref=@e9]\n- textbox "Email" [required ref=@e1]\n- textbox "Password" [required ref=@e2]',
    );
    expect(result).toMatchObject({ status: "signed_in" });
    expect(h.fills().map((f) => f.ref)).toEqual(["@e1", "@e2"]);
  });
});
