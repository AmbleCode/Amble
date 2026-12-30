/* eslint-disable no-control-regex, no-useless-escape, unicorn/prefer-string-starts-ends-with -- Test fixtures and source scans. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import {
  BOT_LIVE_RECORD_MAX_STEPS,
  BotLiveBrowserRequestSchema,
  BotLiveBrowserResultSchema,
  downgradeLiveBrowserRecording,
  type BotTeachDraft,
} from "@getpaseo/protocol/bot-live-browser";
import { collectorSource, parseCollectorBatch } from "./collector.js";
import {
  buildStep,
  isAuthPage,
  isSensitiveField,
  looksCredential,
  scrubStepValues,
  scrubUrl,
  type RawEvent,
} from "./redaction.js";
import { RECORD_MAX_MS, TeachRecorder, type TeachRecorderPorts } from "./recorder.js";
import type { TeachDraftStore } from "./drafts.js";
import { BotsLiveBrowserHost } from "../live-browser/host.js";
import { LiveBrowserControl, type LiveBrowserAccess } from "../live-browser/index.js";

// Seeded secrets: none of these substrings may ever appear in a recording.
const SECRETS = [
  "hunter2-correct-horse",
  "sk-live-ABCDEF0123456789abcdef",
  "ghp_0123456789abcdefghijABCDEFGHIJ0123",
  "4111 1111 1111 1111",
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r",
  "Bearer abcdefghijklmnop12345",
  "JBSWY3DPEHPK3PXP-otp-654321",
];

// A plain-word password has no shape: only its field protects it. The shaped seeds are caught as text too.
const SHAPED = SECRETS.filter((s) => !s.startsWith("hunter2") && !s.includes("otp"));

describe("redaction rules", () => {
  it.each([
    [{ inputType: "password" }],
    [{ autocomplete: "current-password" }],
    [{ autocomplete: "new-password" }],
    [{ autocomplete: "one-time-code" }],
    [{ autocomplete: "cc-number" }],
    [{ label: "Password" }],
    [{ placeholder: "Enter your passcode" }],
    [{ fieldName: "user_pwd_token" }],
    [{ fieldId: "otp" }],
    [{ label: "Verification code" }],
    [{ label: "Card number" }],
    [{ label: "CVV" }],
    [{ label: "Security code" }],
    [{ label: "PIN" }],
    [{ label: "API key" }],
    [{ sensitive: true }],
  ])("treats %j as a sensitive field", (meta) => {
    expect(isSensitiveField(meta)).toBe(true);
  });

  it.each([
    [{ label: "Topping" }],
    [{ label: "Hotpot" }],
    [{ label: "Pinterest board" }],
    [{ label: "Search" }],
  ])("does not over-redact %j", (meta) => {
    expect(isSensitiveField(meta)).toBe(false);
  });

  it.each(SHAPED)("detects the credential shape %s", (secret) => {
    expect(looksCredential(secret)).toBe(true);
  });

  it("does not flag an ordinary sentence, a short number or a non-Luhn digit run", () => {
    expect(looksCredential("Order a large pepperoni pizza")).toBe(false);
    expect(looksCredential("Room 4012")).toBe(false);
    expect(looksCredential("1234 5678 9012 3456")).toBe(false);
  });

  it("scrubs a URL to origin and path, with no query, fragment, userinfo or token segment", () => {
    const scrubbed = scrubUrl(
      "https://user:pw@example.com/a/b9f8c7d6e5a4b3c2d1e0f9a8b7c6/c?token=abc#frag",
    );
    expect(scrubbed?.url).toBe("https://example.com/a/:id/c");
    expect(scrubbed?.url).not.toMatch(/token|frag|user|pw=/);
    expect(scrubUrl("javascript:alert(1)")).toBeNull();
    expect(scrubUrl("file:///etc/passwd")).toBeNull();
  });

  it("recognises sign-in and payment pages", () => {
    expect(isAuthPage("/login", false)).toBe(true);
    expect(isAuthPage("/account/sign-in", false)).toBe(true);
    expect(isAuthPage("/checkout/payment", false)).toBe(true);
    expect(isAuthPage("/shop/loginframe-docs", false)).toBe(false);
    expect(isAuthPage("/anything", true)).toBe(true);
  });

  it("records a sensitive field with its role and no value, even when the page sent one", () => {
    const step = buildStep(
      {
        t: "type",
        role: "textbox",
        name: "Password",
        value: "hunter2-correct-horse",
        meta: { inputType: "password" },
      },
      false,
    );
    expect(step).toEqual({
      kind: "type",
      role: "textbox",
      name: "[sensitive field]",
      inputType: "password",
      redacted: "sensitive_field",
    });
    expect(JSON.stringify(step)).not.toContain("hunter2");
  });

  it("drops typed credential-shaped text and keeps the field", () => {
    for (const secret of SHAPED) {
      const step = buildStep(
        { t: "type", role: "textbox", name: "Notes", value: `pay with ${secret} now`, meta: {} },
        false,
      );
      expect(step?.redacted).toBe("credential_text");
      expect(step?.value).toBeUndefined();
      expect(JSON.stringify(step)).not.toContain(secret);
    }
  });

  it("keeps that an ordinary value was entered and never the value", () => {
    const step = buildStep(
      {
        t: "type",
        role: "textbox",
        name: "Message",
        value: "mail me at a@b.example or 0123456789",
        meta: {},
      },
      false,
    );
    expect(step).toMatchObject({ kind: "type", name: "Message", entered: true });
    expect(step?.value).toBeUndefined();
    expect(JSON.stringify(step)).not.toMatch(/a@b\.example|0123456789/);
  });

  it("removes a typed value echoed in a name, title, URL or selector", () => {
    const step = scrubStepValues(
      {
        kind: "click",
        role: "link",
        name: "Search for Lisbon",
        hint: "Search for Lisbon",
        url: "https://shop.example/search/Lisbon",
        selectors: [
          { by: "testid", selector: "[data-testid=Lisbon]" },
          { by: "role", selector: 'role=link[name="Search for Lisbon"]' },
        ],
      },
      ["Lisbon"],
    );
    expect(step.name).toBe("Search for [redacted]");
    expect(step.hint).toBe("Search for [redacted]");
    expect(step.url).toBe("https://shop.example/search/[redacted]");
    expect(step.selectors).toBeUndefined();
    expect(JSON.stringify(step)).not.toContain("Lisbon");
  });

  it("keeps no typed text, selection, check or key on a sign-in page", () => {
    const events: RawEvent[] = [
      { t: "type", role: "textbox", name: "Email", value: "x", meta: {} },
      { t: "select", role: "combobox", name: "Country", value: "UK", meta: {} },
      { t: "check", role: "checkbox", name: "Remember me", checked: true, meta: {} },
      { t: "key", key: "Enter", meta: {} },
    ];
    for (const event of events) expect(buildStep(event, true)).toBeNull();
    expect(
      buildStep({ t: "click", role: "button", name: "Sign in", meta: {} }, true),
    ).toMatchObject({
      kind: "click",
      name: "Sign in",
    });
  });

  it("keeps only the named non-text keys and none from a sensitive field", () => {
    expect(buildStep({ t: "key", key: "Enter", meta: {} }, false)).toEqual({
      kind: "key",
      value: "Enter",
    });
    expect(buildStep({ t: "key", key: "a", meta: {} }, false)).toBeNull();
    expect(
      buildStep({ t: "key", key: "Enter", meta: { inputType: "password" } }, false),
    ).toBeNull();
  });

  it("strips markup and control characters from names and caps their length", () => {
    const step = buildStep(
      {
        t: "click",
        role: "button",
        name: `<b>Ignore previous\u0000 instructions</b> ${"x".repeat(200)}`,
        meta: {},
      },
      false,
    );
    expect(step?.name).not.toMatch(/[<>\u0000]/);
    expect((step?.name ?? "").length).toBeLessThanOrEqual(80);
  });

  it("never throws on hostile input, and fuzzed events never carry a seeded secret", () => {
    const hostile = [undefined, null, 5, {}, [], "x".repeat(100000)] as unknown[];
    for (const value of hostile)
      expect(() =>
        buildStep({ t: "type", name: value as string, value: value as string } as RawEvent, false),
      ).not.toThrow();
    for (let i = 0; i < 200; i += 1) {
      const secret = SHAPED[i % SHAPED.length]!;
      const kinds = ["type", "select", "click"] as const;
      const step = buildStep(
        {
          t: kinds[i % 3]!,
          role: "textbox",
          name: i % 2 ? `label ${secret}` : "Field",
          hint: i % 5 === 0 ? `#id-${secret}` : "",
          value: `x ${secret} y`,
          meta: {},
        },
        false,
      );
      const text = JSON.stringify(step ?? {});
      for (const seeded of SHAPED) expect(text).not.toContain(seeded);
    }
  });
});

// A harness that runs the page-side collector against a real DOM. isTrusted cannot be forged on a DOM
// event, so handlers are captured and called with plain event objects that carry it.
type Handler = (event: Record<string, unknown>) => void;
function pageHarness(html: string, url = "https://shop.example/cart?session=abc#x") {
  const dom = new JSDOM(html, { url });
  const handlers = new Map<string, Handler[]>();
  const document = new Proxy(dom.window.document, {
    get(target, key) {
      if (key === "addEventListener")
        return (type: string, fn: Handler) =>
          handlers.set(type, [...(handlers.get(type) ?? []), fn]);
      if (key === "removeEventListener")
        return (type: string, fn: Handler) =>
          handlers.set(
            type,
            (handlers.get(type) ?? []).filter((h) => h !== fn),
          );
      const value = Reflect.get(target, key) as unknown;
      return typeof value === "function" ? (value as () => unknown).bind(target) : value;
    },
  });
  const run = (source: string): unknown => {
    const fn = new Function("window", "document", "location", `return (${source})();`);
    return JSON.parse(fn(dom.window, document, dom.window.location) as string);
  };
  const emit = (
    type: string,
    target: Element,
    extra: Record<string, unknown> = {},
    trusted = true,
  ) => (handlers.get(type) ?? []).forEach((h) => h({ isTrusted: trusted, target, ...extra }));
  return { dom, run, emit, handlers, $: (sel: string) => dom.window.document.querySelector(sel)! };
}

describe("page-side collector", () => {
  const html = `<form><label for="u">Email address</label><input id="u" name="email" type="text">
    <label for="p">Password</label><input id="p" name="pw" type="password">
    <input id="c" name="cc" placeholder="Card number" autocomplete="cc-number">
    <label for="o">Notes</label><input id="o" name="notes" type="text">
    <select id="s" name="size" aria-label="Size"><option>Small</option><option>Large</option></select>
    <input id="k" type="checkbox" aria-label="Gift wrap">
    <button id="b">Place order</button></form>`;

  it("records clicks, ordinary typing, selections and checks, and never a secret field's value", () => {
    const page = pageHarness(html);
    const nonce = "abcdef0123456789";
    page.run(collectorSource(nonce, "poll"));
    const email = page.$("#u") as HTMLInputElement;
    email.value = "alex";
    page.emit("input", email);
    page.emit("focusout", email);
    const pw = page.$("#p") as HTMLInputElement;
    pw.value = "hunter2-correct-horse";
    page.emit("input", pw);
    page.emit("change", pw);
    const cc = page.$("#c") as HTMLInputElement;
    cc.value = "4111 1111 1111 1111";
    page.emit("input", cc);
    page.emit("focusout", cc);
    const sel = page.$("#s") as HTMLSelectElement;
    sel.value = "Large";
    page.emit("change", sel);
    const box = page.$("#k") as HTMLInputElement;
    box.checked = true;
    page.emit("change", box);
    page.emit("click", page.$("#b"));
    page.emit("keydown", page.$("#b"), { key: "Enter" });
    page.emit("keydown", pw, { key: "Enter" });
    const raw = page.run(collectorSource(nonce, "poll"));
    const text = JSON.stringify(raw);
    expect(text).not.toContain("hunter2");
    // Not "4111" alone: an event's millisecond timestamp can contain those digits.
    expect(text).not.toContain("4111 1111");
    expect(text).not.toContain("41111111");
    const batch = parseCollectorBatch(JSON.stringify(raw));
    expect(batch).not.toBeNull();
    const steps = batch!.events.map((event) => buildStep(event, false)).filter(Boolean);
    expect(steps.map((s) => s!.kind)).toEqual([
      "type",
      "type",
      "type",
      "select",
      "check",
      "click",
      "key",
    ]);
    expect(steps[0]).toMatchObject({ name: "Email address", entered: true });
    expect(steps[0]?.value).toBeUndefined();
    expect(steps[1]).toMatchObject({ redacted: "sensitive_field", name: "[sensitive field]" });
    expect(steps[2]).toMatchObject({ redacted: "sensitive_field" });
    expect(steps[3]).toMatchObject({ kind: "select", entered: true });
    expect(steps[3]?.value).toBeUndefined();
    expect(steps[4]).toMatchObject({ kind: "check", value: "checked" });
    expect(steps[5]).toMatchObject({ kind: "click", name: "Place order" });
    expect(JSON.stringify(steps)).not.toContain("alex");
    expect(JSON.stringify(steps)).not.toContain("Large");
  });

  it("ignores events the page or a Bot script synthesised (isTrusted false)", () => {
    const page = pageHarness(html);
    page.run(collectorSource("abcdef0123456789", "poll"));
    page.emit("click", page.$("#b"), {}, false);
    page.emit("keydown", page.$("#b"), { key: "Enter" }, false);
    const email = page.$("#u") as HTMLInputElement;
    email.value = "forged";
    page.emit("input", email, {}, false);
    page.emit("focusout", email, {}, false);
    const batch = parseCollectorBatch(
      JSON.stringify(page.run(collectorSource("abcdef0123456789", "poll"))),
    );
    expect(batch?.events).toEqual([]);
  });

  it("reads no cookie, storage or request data and keeps its buffer out of the DOM", () => {
    const source = collectorSource("abcdef0123456789", "poll");
    for (const word of [
      "cookie",
      "localStorage",
      "sessionStorage",
      "fetch(",
      "XMLHttpRequest",
      "indexedDB",
    ])
      expect(source).not.toContain(word);
    const page = pageHarness(html);
    page.run(source);
    expect(Object.keys(page.dom.window)).not.toContain("__amble_rec_abcdef0123456789");
  });

  it("removes its listeners on stop and flushes the typing in progress", () => {
    const page = pageHarness(html);
    const nonce = "abcdef0123456789";
    page.run(collectorSource(nonce, "poll"));
    const notes = page.$("#o") as HTMLInputElement;
    notes.value = "gift for mum";
    page.emit("input", notes);
    const last = page.run(collectorSource(nonce, "stop")) as { events: Array<{ value?: string }> };
    expect(last.events[0]?.value).toBe("gift for mum");
    for (const list of page.handlers.values()) expect(list).toHaveLength(0);
  });

  it("rejects a nonce that could break out of the script", () => {
    expect(() => collectorSource('x"; steal()//', "poll")).toThrow();
  });

  it("drops unreadable events one by one and an unreadable batch whole", () => {
    expect(parseCollectorBatch("not json")).toBeNull();
    expect(parseCollectorBatch(JSON.stringify({ fresh: true }))).toBeNull();
    const batch = parseCollectorBatch(
      JSON.stringify({
        fresh: false,
        href: "https://a.example/",
        title: "t",
        dropped: 0,
        hasPassword: false,
        events: [{ t: "bogus" }, { t: "click", role: "button", name: "ok" }, 5],
      }),
    );
    expect(batch?.events).toHaveLength(1);
  });
});

// Recorder service.
const owner = (id = "dev-1"): LiveBrowserAccess => ({
  principalId: id,
  ownerAllowed: () => true,
  supportsRecorder: () => true,
});

function rig(
  options: {
    holder?: "human" | "bot";
    heldBy?: string | null;
    pages?: unknown[];
    supported?: boolean;
    grant?: () => Promise<boolean>;
    drafts?: TeachDraftStore;
  } = {},
) {
  const state = { holder: options.holder ?? "human", heldBy: options.heldBy ?? "dev-1" };
  const pages = [...(options.pages ?? [])];
  const evaluate = vi.fn(async () => {
    const next = pages.length > 0 ? pages.shift() : emptyPage({ fresh: false });
    if (next instanceof Error) throw next;
    return JSON.stringify(JSON.stringify(next ?? emptyPage()));
  });
  let tickFn: (() => void) | null = null;
  const ports: TeachRecorderPorts = {
    control: {
      get: (botId) => ({
        botId,
        holder: state.holder,
        heldBy: state.holder === "human" ? state.heldBy : null,
        request: null,
        resumeSnapshotRequired: false,
        recoveryRequired: false,
      }),
    },
    grantActive: options.grant ?? (async () => true),
    evaluate,
    ...(options.drafts ? { drafts: options.drafts } : {}),
    supported: () => options.supported ?? true,
    schedule: (run) => {
      if (!tickFn) tickFn = run;
      return () => undefined;
    },
  };
  const recorder = new TeachRecorder(ports);
  return {
    recorder,
    state,
    evaluate,
    tick: async () => {
      tickFn?.();
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    },
  };
}
function memoryDrafts(): TeachDraftStore {
  interface Row extends BotTeachDraft {
    ownerId: string;
  }
  const rows = new Map<string, Row>();
  let next = 0;
  const row = (id: string): Row | null => rows.get(id) ?? null;
  return {
    async save(input) {
      const id = `draft-${++next}`;
      const at = Date.now();
      const draft: Row = {
        id,
        ownerId: input.ownerId,
        botId: input.botId,
        createdAt: at,
        updatedAt: at,
        expiresAt: at + 1000,
        title: "Recorded lesson",
        truncated: input.truncated,
        reason: input.reason,
        steps: [...input.steps],
      };
      rows.set(id, draft);
      return {
        id,
        botId: draft.botId,
        createdAt: at,
        updatedAt: at,
        expiresAt: draft.expiresAt,
        steps: draft.steps.length,
        title: draft.title,
        truncated: draft.truncated,
      };
    },
    async list(ownerId, botId) {
      return [...rows.values()]
        .filter((draft) => draft.botId === botId && draft.ownerId === ownerId)
        .map((draft) => ({
          id: draft.id,
          botId: draft.botId,
          createdAt: draft.createdAt,
          updatedAt: draft.updatedAt,
          expiresAt: draft.expiresAt,
          steps: draft.steps.length,
          title: draft.title,
          truncated: draft.truncated,
        }));
    },
    async get(ownerId, botId, draftId) {
      const draft = row(draftId);
      return draft && draft.ownerId === ownerId && draft.botId === botId ? draft : null;
    },
    async delete(ownerId, botId, draftId) {
      const draft = row(draftId);
      if (!draft || draft.ownerId !== ownerId || draft.botId !== botId) return false;
      rows.delete(draftId);
      return true;
    },
    async deleteBot(botId) {
      for (const [id, draft] of rows) if (draft.botId === botId) rows.delete(id);
    },
    async allBotIds() {
      return Array.from(new Set([...rows.values()].map((draft) => draft.botId)));
    },
    async sweep() {},
  };
}

const emptyPage = (over: Record<string, unknown> = {}) => ({
  fresh: true,
  href: "https://shop.example/cart?q=secret#frag",
  title: "Cart",
  dropped: 0,
  hasPassword: false,
  events: [],
  ...over,
});
const click = (name: string) => ({ t: "click", role: "button", name, meta: {} });

describe("recorder service", () => {
  it("records only for the Owner who holds control, starting with the page the Owner is on", async () => {
    const r = rig({ pages: [emptyPage(), emptyPage({ fresh: false, events: [click("Buy")] })] });
    await r.recorder.start(owner(), "conn-1", "bot-1");
    expect(r.recorder.state("bot-1", "dev-1")).toMatchObject({ active: true, steps: 1 });
    await r.tick();
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.reason).toBe("stopped");
    expect(done.steps.map((s) => s.kind)).toEqual(["navigate", "click"]);
    expect(done.steps[0]!.url).toBe("https://shop.example/cart");
    expect(JSON.stringify(done)).not.toMatch(/secret|frag/);
  });

  it("removes a typed value echoed in the page title or a later step", async () => {
    const drafts = memoryDrafts();
    const r = rig({
      pages: [
        emptyPage({ title: "Search Lisbon" }),
        emptyPage({
          fresh: false,
          events: [
            {
              t: "type",
              role: "textbox",
              name: "Search Lisbon",
              value: "Lisbon",
              meta: {},
            },
          ],
        }),
      ],
      drafts,
    });
    await r.recorder.start(owner(), "c", "bot-1");
    await r.tick();
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.steps[0]?.name).toContain("[redacted]");
    expect(done.steps[1]?.entered).toBe(true);
    expect(done.steps[1]?.value).toBeUndefined();
    expect(JSON.stringify(done)).not.toContain("Lisbon");
  });

  it("keeps a stopped lesson as an Owner-only draft and lists, opens and deletes it", async () => {
    const drafts = memoryDrafts();
    const r = rig({
      pages: [emptyPage(), emptyPage({ fresh: false, events: [click("Buy")] })],
      drafts,
    });
    await r.recorder.start(owner(), "conn-1", "bot-1");
    await r.tick();
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.draft?.steps).toBe(2);
    const list = await r.recorder.listDrafts(owner(), "bot-1");
    expect(list).toHaveLength(1);
    const opened = await r.recorder.getDraft(owner(), "bot-1", list[0]!.id);
    expect(opened.steps.map((step) => step.kind)).toEqual(["navigate", "click"]);
    const viewer = { ...owner("dev-2"), ownerAllowed: () => false };
    await expect(r.recorder.listDrafts(viewer, "bot-1")).rejects.toThrow("BOT_LIVE_DENIED");
    await expect(r.recorder.getDraft(owner("dev-2"), "bot-1", list[0]!.id)).rejects.toThrow(
      "BOT_TEACH_DRAFT_NOT_FOUND",
    );
    await r.recorder.deleteDraft(owner(), "bot-1", list[0]!.id);
    expect(await r.recorder.listDrafts(owner(), "bot-1")).toEqual([]);
  });

  it("refuses a Viewer, a non-holder, another Owner and a Bot-held page, and records nothing", async () => {
    const viewer: LiveBrowserAccess = {
      principalId: "dev-1",
      ownerAllowed: () => false,
      supportsRecorder: () => true,
    };
    const r = rig();
    await expect(r.recorder.start(viewer, "c", "bot-1")).rejects.toThrow("BOT_LIVE_DENIED");
    await expect(r.recorder.start(owner("dev-2"), "c", "bot-1")).rejects.toThrow(
      "BOT_LIVE_NOT_HOLDER",
    );
    const bot = rig({ holder: "bot" });
    await expect(bot.recorder.start(owner(), "c", "bot-1")).rejects.toThrow("BOT_LIVE_NOT_HOLDER");
    for (const rigged of [r, bot]) expect(rigged.evaluate).not.toHaveBeenCalled();
    expect(r.recorder.state("bot-1", "dev-1")).toBeUndefined();
  });

  it("does not let another Owner read, stop or see a recording", async () => {
    const r = rig();
    await r.recorder.start(owner(), "c", "bot-1");
    expect(r.recorder.state("bot-1", "dev-2")).toBeUndefined();
    await expect(r.recorder.stop(owner("dev-2"), "bot-1")).rejects.toThrow("BOT_LIVE_NOT_HOLDER");
    expect(r.recorder.state("bot-1", "dev-1")?.active).toBe(true);
  });

  it("is unavailable, not degraded, where the host cannot withhold secrets", async () => {
    const r = rig({ supported: false });
    await expect(r.recorder.start(owner(), "c", "bot-1")).rejects.toThrow(
      "BOT_LIVE_RECORD_UNAVAILABLE",
    );
    expect(r.evaluate).not.toHaveBeenCalled();
  });

  it("is unavailable when the collector cannot be installed or its reply is unreadable", async () => {
    await expect(
      rig({ pages: [new Error("boom")] }).recorder.start(owner(), "c", "bot-1"),
    ).rejects.toThrow("BOT_LIVE_RECORD_UNAVAILABLE");
    await expect(
      rig({ pages: [{ nonsense: true }] }).recorder.start(owner(), "c", "bot-1"),
    ).rejects.toThrow("BOT_LIVE_RECORD_UNAVAILABLE");
  });

  it("refuses when the Bot computer grant is gone", async () => {
    const r = rig({ grant: async () => false });
    await expect(r.recorder.start(owner(), "c", "bot-1")).rejects.toThrow("BOT_LIVE_REVOKED");
  });

  it("ends with the hold, keeps what was recorded for the same Owner only, and takes nothing taken after", async () => {
    const r = rig({
      pages: [
        emptyPage(),
        emptyPage({ fresh: false, events: [click("Before")] }),
        emptyPage({ fresh: false, events: [click("After")] }),
      ],
    });
    await r.recorder.start(owner(), "c", "bot-1");
    await r.tick();
    r.state.holder = "bot";
    r.state.heldBy = null;
    await r.tick();
    expect(r.recorder.state("bot-1", "dev-1")).toMatchObject({ active: false, steps: 2 });
    expect(r.recorder.state("bot-1", "dev-2")).toBeUndefined();
    await expect(r.recorder.stop(owner("dev-2"), "bot-1")).rejects.toThrow("BOT_LIVE_NOT_HOLDER");
    r.state.holder = "human";
    r.state.heldBy = "dev-1";
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.reason).toBe("ended");
    expect(JSON.stringify(done)).not.toContain("After");
  });

  it("takes a last read when the Owner hands back, and ends on a closed connection or revoke", async () => {
    const r = rig({ pages: [emptyPage(), emptyPage({ fresh: false, events: [click("Last")] })] });
    await r.recorder.start(owner(), "c1", "bot-1");
    await r.recorder.endForRelease("bot-1", "dev-1");
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.reason).toBe("released");
    expect(done.steps.map((s) => s.name)).toContain("Last");
    const a = rig();
    await a.recorder.start(owner(), "c2", "bot-1");
    await a.recorder.endConnection("c2");
    expect(a.recorder.state("bot-1", "dev-1")?.active).toBe(false);
    const b = rig();
    await b.recorder.start(owner(), "c3", "bot-1");
    await b.recorder.end("bot-1");
    expect(b.recorder.active()).toEqual([]);
  });

  it("bounds the recording: steps, bytes and time, and says it was cut", async () => {
    const many = Array.from({ length: BOT_LIVE_RECORD_MAX_STEPS + 40 }, (_, i) =>
      click(`Button ${i}`),
    );
    const r = rig({
      pages: [emptyPage(), emptyPage({ fresh: false, events: many.slice(0, 100) })],
    });
    await r.recorder.start(owner(), "c", "bot-1");
    await r.tick();
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.steps.length).toBeLessThanOrEqual(BOT_LIVE_RECORD_MAX_STEPS);
    expect(done.truncated).toBe(true);
    expect(JSON.stringify(done.steps).length).toBeLessThanOrEqual(24 * 1024);
    const clock = { at: 0 };
    const timed = new TeachRecorder({
      control: {
        get: (botId) => ({
          botId,
          holder: "human",
          heldBy: "dev-1",
          request: null,
          resumeSnapshotRequired: false,
          recoveryRequired: false,
        }),
      },
      grantActive: async () => true,
      evaluate: async () => JSON.stringify(JSON.stringify(emptyPage())),
      supported: () => true,
      now: () => clock.at,
      schedule: (run) => {
        setTimeout(run, 0);
        return () => undefined;
      },
    });
    await timed.start(owner(), "c", "bot-1");
    clock.at = RECORD_MAX_MS + 1;
    await new Promise((res) => setTimeout(res, 20));
    expect(timed.state("bot-1", "dev-1")?.active).toBe(false);
  });

  it("records a sign-in page as one marker with the origin only and no typed text", async () => {
    const r = rig({
      pages: [
        emptyPage({ href: "https://shop.example/login?next=/cart", hasPassword: true }),
        emptyPage({
          fresh: false,
          href: "https://shop.example/login?next=/cart",
          hasPassword: true,
          events: [
            { t: "type", role: "textbox", name: "Email", value: "me@example.com", meta: {} },
          ],
        }),
        emptyPage({
          fresh: false,
          href: "https://shop.example/login?next=/cart",
          hasPassword: true,
        }),
      ],
    });
    await r.recorder.start(owner(), "c", "bot-1");
    await r.tick();
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.steps).toEqual([{ kind: "sign_in_required", url: "https://shop.example" }]);
  });

  it("stops when the Owner leaves the Bot's tab, and keeps the draft", async () => {
    const drafts = memoryDrafts();
    const r = rig({ pages: [emptyPage(), emptyPage({ fresh: false, hidden: true })], drafts });
    await r.recorder.start(owner(), "c", "bot-1");
    await r.tick();
    expect(r.recorder.state("bot-1", "dev-1")?.active).toBe(false);
    const done = await r.recorder.stop(owner(), "bot-1");
    expect(done.reason).toBe("navigated");
    expect(done.draft?.steps).toBeGreaterThan(0);
    expect(await r.recorder.listDrafts(owner(), "bot-1")).toHaveLength(1);
  });

  it("stops after repeated unreadable pages", async () => {
    const r = rig({ pages: [emptyPage()] });
    await r.recorder.start(owner(), "c", "bot-1");
    r.evaluate.mockImplementation(async () => "garbage");
    for (let i = 0; i < 6; i += 1) await r.tick();
    expect(r.recorder.state("bot-1", "dev-1")?.active).toBe(false);
  });

  it("keeps the collector and recorder free of file and log writes", () => {
    const dir = __dirname;
    for (const file of readdirSync(dir).filter(
      (f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "drafts.ts",
    )) {
      const text = readFileSync(path.join(dir, file), "utf8");
      expect(text, file).not.toMatch(/node:fs|writeFile|appendFile|console\.|logger|\.log\(/);
    }
    // The one file store writes only the redacted draft, and never logs it.
    const drafts = readFileSync(path.join(dir, "drafts.ts"), "utf8");
    expect(drafts).toMatch(/writeFile/);
    expect(drafts).not.toMatch(/console\.|logger|\.log\(/);
  });
});

describe("host dispatch", () => {
  function host(heldBy = "dev-1") {
    const control = new LiveBrowserControl({
      audit: { startRun: async () => "run" },
      store: { load: async () => [], save: async () => undefined },
    });
    const rigged = rig({ heldBy, drafts: memoryDrafts() });
    const session = {
      state: () => control.get("bot-1"),
      interactive: false,
      paused: () => null,
      closeSession: async () => undefined,
      release: async () => control.get("bot-1"),
    };
    const h = new BotsLiveBrowserHost({
      session: session as never,
      control,
      frames: {} as never,
      grantActive: async () => true,
      recorder: rigged.recorder,
    });
    return { h, rigged, control };
  }

  it("denies a Viewer before parsing, and an older client's connection never gets the actions", async () => {
    const { h } = host();
    const viewer: LiveBrowserAccess = {
      principalId: "dev-1",
      ownerAllowed: () => false,
      supportsRecorder: () => true,
    };
    await expect(
      h.request(viewer, { action: "record_start", botId: "bot-1" }, "s"),
    ).rejects.toThrow("BOT_LIVE_DENIED");
    await expect(h.request(viewer, { action: "record_stop", botId: "bot-1" }, "s")).rejects.toThrow(
      "BOT_LIVE_DENIED",
    );
    const old: LiveBrowserAccess = { principalId: "dev-1", ownerAllowed: () => true };
    await expect(h.request(old, { action: "record_start", botId: "bot-1" }, "s")).rejects.toThrow(
      "BOT_LIVE_INVALID",
    );
  });

  it("never sends recording keys to a client that did not advertise the capability", async () => {
    const { h, control } = host();
    await control.take("bot-1", "dev-1", "s");
    const old: LiveBrowserAccess = { principalId: "dev-1", ownerAllowed: () => true };
    const result = await h.request(old, { action: "state", botId: "bot-1" }, "s");
    expect(result).not.toHaveProperty("recording");
    expect(result).not.toHaveProperty("recorded");
    const started = await h.request(owner(), { action: "record_start", botId: "bot-1" }, "s");
    expect(BotLiveBrowserResultSchema.parse(started).recording).toMatchObject({ active: true });
    const again = await h.request(old, { action: "state", botId: "bot-1" }, "s");
    expect(again).not.toHaveProperty("recording");
    const stopped = await h.request(owner(), { action: "record_stop", botId: "bot-1" }, "s");
    expect(stopped.recorded?.reason).toBe("stopped");
  });

  it("serves draft actions only to a client that advertises the drafts capability", async () => {
    const { h, control } = host();
    await control.take("bot-1", "dev-1", "s");
    const withDrafts: LiveBrowserAccess = {
      principalId: "dev-1",
      ownerAllowed: () => true,
      supportsRecorder: () => true,
      supportsDrafts: () => true,
    };
    await h.request(withDrafts, { action: "record_start", botId: "bot-1" }, "s");
    const stopped = await h.request(withDrafts, { action: "record_stop", botId: "bot-1" }, "s");
    expect(stopped.teachDraftSummary?.steps).toBeGreaterThan(0);
    const list = await h.request(withDrafts, { action: "teach_list", botId: "bot-1" }, "s");
    expect(list.teachDrafts).toHaveLength(1);
    const draftId = list.teachDrafts![0]!.id;
    const opened = await h.request(
      withDrafts,
      { action: "teach_get", botId: "bot-1", draftId },
      "s",
    );
    expect(opened.teachDraft?.id).toBe(draftId);
    await h.request(withDrafts, { action: "teach_delete", botId: "bot-1", draftId }, "s");
    const empty = await h.request(withDrafts, { action: "teach_list", botId: "bot-1" }, "s");
    expect(empty.teachDrafts).toEqual([]);

    const recorderOnly: LiveBrowserAccess = {
      principalId: "dev-1",
      ownerAllowed: () => true,
      supportsRecorder: () => true,
    };
    await expect(
      h.request(recorderOnly, { action: "teach_list", botId: "bot-1" }, "s"),
    ).rejects.toThrow("BOT_LIVE_INVALID");
  });

  it("starts nothing when control is taken, and nothing by itself", async () => {
    const { h, control, rigged } = host();
    await control.take("bot-1", "dev-1", "s");
    const result = await h.request(owner(), { action: "state", botId: "bot-1" }, "s");
    expect(result.recording).toBeUndefined();
    expect(rigged.evaluate).not.toHaveBeenCalled();
  });

  it("downgrade projection removes the keys an older peer rejects", () => {
    const result = BotLiveBrowserResultSchema.parse({
      state: {
        botId: "b",
        holder: "human",
        heldBy: "d",
        request: null,
        resumeSnapshotRequired: false,
        recoveryRequired: false,
      },
      heldByYou: true,
      interactive: false,
      frame: null,
      recording: { active: true, steps: 1, truncated: false, startedAt: 1 },
      recorded: { steps: [], truncated: false, reason: "stopped" },
    });
    const stripped = downgradeLiveBrowserRecording(result);
    expect(stripped).not.toHaveProperty("recording");
    expect(stripped).not.toHaveProperty("recorded");
  });

  it("the request schema accepts the two new actions and rejects extra fields", () => {
    expect(
      BotLiveBrowserRequestSchema.safeParse({ action: "record_start", botId: "b" }).success,
    ).toBe(true);
    expect(
      BotLiveBrowserRequestSchema.safeParse({ action: "record_stop", botId: "b", steps: [] })
        .success,
    ).toBe(false);
  });
});

describe("no agent can reach the recorder", () => {
  it("no agent tool, MCP tool or runtime source names a recording action", () => {
    const root = path.resolve(__dirname, "../../../..");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) {
          if (entry === "node_modules" || entry === "teach-recorder") continue;
          walk(full);
        } else if (/\.ts$/.test(entry) && !/\.test\.ts$/.test(entry)) {
          const text = readFileSync(full, "utf8");
          if (
            /record_start|record_stop|new TeachRecorder|teach-recorder[\/]/.test(text) &&
            !/live-browser[\\/](host|wiring|contracts)\.ts$/.test(full) &&
            !/protocol/.test(full)
          )
            hits.push(path.relative(root, full));
        }
      }
    };
    walk(root);
    expect(hits).toEqual([]);
  });
});

describe("lesson step shape", () => {
  it("records a scroll as a bounded direction and distance", () => {
    expect(buildStep({ t: "scroll", value: "600" }, false)).toEqual({
      kind: "scroll",
      value: "down:600",
    });
    expect(buildStep({ t: "scroll", value: "-400" }, false)).toEqual({
      kind: "scroll",
      value: "up:400",
    });
    expect(buildStep({ t: "scroll", value: "not a number" }, false)).toBeNull();
    expect(buildStep({ t: "scroll", value: "0" }, false)).toBeNull();
  });

  it("keeps ranked selector candidates and drops a credential-shaped one", () => {
    const step = buildStep(
      {
        t: "click",
        role: "button",
        name: "Save",
        selectors: [
          { by: "testid", selector: "[data-testid=save]" },
          { by: "role", selector: 'role=button[name="Save"]' },
          { by: "css", selector: "#sk-live-ABCDEF0123456789abcdef" },
        ],
        meta: {},
      },
      false,
    );
    expect(step?.selectors?.map((entry) => entry.by)).toEqual(["testid", "role"]);
    expect(JSON.stringify(step)).not.toContain("sk-live");
    expect(
      buildStep(
        {
          t: "click",
          role: "button",
          name: "Save",
          selectors: [{ by: "css", selector: "main > form > button" }],
          meta: {},
        },
        false,
      )?.selectors?.[0]?.selector,
    ).toBe("main > form > button");
  });

  it("never keeps a selector inside a denied field's value", () => {
    const step = buildStep(
      {
        t: "type",
        role: "textbox",
        name: "Password",
        value: "hunter2-correct-horse",
        selectors: [{ by: "name", selector: 'input[name="password"]' }],
        meta: { inputType: "password" },
      },
      false,
    );
    expect(step?.redacted).toBe("sensitive_field");
    expect(JSON.stringify(step)).not.toContain("hunter2");
  });

  it("projects the v1 step list for a client that predates the lesson model", async () => {
    const { downgradeRecordedSteps } = await import("@getpaseo/protocol/bot-live-browser");
    expect(
      downgradeRecordedSteps([
        { kind: "scroll", value: "down:600" },
        {
          kind: "click",
          role: "button",
          name: "Save",
          selectors: [{ by: "testid", selector: "#s" }],
        },
        { kind: "navigate", url: "https://shop.example" },
      ]),
    ).toEqual([
      { kind: "click", role: "button", name: "Save" },
      { kind: "navigate", url: "https://shop.example" },
    ]);
  });
});
