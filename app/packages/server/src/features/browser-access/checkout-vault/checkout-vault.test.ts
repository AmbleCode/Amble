import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { BrowserToolsExecuteInput } from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import { CHECKOUT_REQUEST_PREFIX, CheckoutVault, type CheckoutVaultEvent } from "./service.js";
import { createCheckoutPromptBridge, handleCheckoutPromptResponse } from "./host.js";
import {
  createCheckoutVaultStore,
  createClaimLedger,
  luhnValid,
  normalizeCardInput,
} from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const CARD = "4242424242424242";
const ADDRESS = {
  name: "Ada Lovelace",
  line1: "12 Analytical Way",
  city: "London",
  region: "Greater London",
  postalCode: "SW1A 1AA",
  country: "United Kingdom",
  phone: "+44 20 7946 0000",
};
const CARD_FORM = [
  '- textbox "Card number" [ref=@e1]',
  '- textbox "Name on card" [ref=@e2]',
  '- textbox "Expiration month" [ref=@e3]',
  '- textbox "Expiration year" [ref=@e4]',
  '- textbox "Security code" [ref=@e5]',
].join("\n");
const ADDRESS_FORM = [
  '- textbox "Full name" [ref=@e1]',
  '- textbox "Address line 1" [ref=@e2]',
  '- textbox "Address line 2" [ref=@e3]',
  '- textbox "City" [ref=@e4]',
  '- textbox "State" [ref=@e5]',
  '- textbox "ZIP code" [ref=@e6]',
  '- textbox "Country" [ref=@e7]',
  '- textbox "Phone" [ref=@e8]',
].join("\n");

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function harness(
  options: {
    snapshot?: string;
    failFillAtIndex?: number;
    now?: () => Date;
  } = {},
) {
  const home = createTempDirSync("amble-checkout-vault-", { cleanup: "manual" });
  dirs.push(home);
  const calls: BrowserToolsExecuteInput[] = [];
  const events: CheckoutVaultEvent[] = [];
  const state = {
    url: "https://shop.example.com/checkout",
    snapshot: options.snapshot ?? CARD_FORM,
  };
  let fillIndex = 0;
  const broker = {
    async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
      calls.push(input);
      const command = input.command;
      if (command.command === "snapshot")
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
      if (command.command === "fill") {
        fillIndex += 1;
        if (options.failFillAtIndex === fillIndex)
          return {
            requestId: "r",
            ok: false,
            error: { code: "browser_failed", message: "no" },
          } as unknown as BrowserToolsResponsePayload;
      }
      return {
        requestId: "r",
        ok: true,
        result: { command: command.command, browserId: BROWSER_ID, ref: "@e1" },
      } as BrowserToolsResponsePayload;
    },
  };
  const store = createCheckoutVaultStore(home);
  const claims = createClaimLedger(home);
  const service = new CheckoutVault({
    broker,
    store,
    claims,
    emit: (_agent, event) => events.push(event),
    hasPromptSurface: () => true,
    ...(options.now ? { now: options.now } : {}),
  });
  const context = { agentId: "agent-1", cwd: "/repo", browserId: BROWSER_ID };
  const fills = () =>
    calls
      .filter((call) => call.command.command === "fill")
      .map((call) => (call.command as { args: { ref: string; value: string } }).args);
  const requestId = (index = 0) =>
    (events.filter((event) => event.type === "requested")[index] as { requestId: string })
      .requestId;
  const requested = () =>
    vi.waitFor(() => expect(events.some((event) => event.type === "requested")).toBe(true));
  return { home, state, service, store, claims, events, context, fills, requestId, requested };
}

describe("checkout vault store", () => {
  test("validates card numbers and expiry, and never stores a CVV field", () => {
    expect(luhnValid(CARD)).toBe(true);
    expect(luhnValid("4242424242424241")).toBe(false);
    const normalized = normalizeCardInput(
      { number: "4242 4242 4242 4242", holder: " Ada ", expMonth: "12", expYear: "30" },
      new Date(2026, 11, 18),
    );
    expect(normalized).toMatchObject({ number: CARD, holder: "Ada", expMonth: 12, expYear: 2030 });
    expect(() =>
      normalizeCardInput(
        { number: CARD, holder: "Ada", expMonth: "12", expYear: "20" },
        new Date(2026, 11, 18),
      ),
    ).toThrow();
  });

  test("saves cards and addresses encrypted, deduplicates, lists safe summaries and removes", async () => {
    const home = createTempDirSync("amble-checkout-store-", { cleanup: "manual" });
    dirs.push(home);
    const store = createCheckoutVaultStore(home);
    const summary = await store.saveCard({
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
      label: "Personal",
    });
    expect(summary).toMatchObject({
      label: "Personal",
      brand: "Visa",
      last4: "4242",
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
    });
    expect(await store.listCards()).toHaveLength(1);
    // Re-saving the same card updates instead of adding a duplicate.
    await store.saveCard({ number: CARD, holder: "Ada Lovelace", expMonth: 12, expYear: 2030 });
    expect(await store.listCards()).toHaveLength(1);
    const files = readdirSync(path.join(home, "checkout-vault"));
    for (const file of files) {
      const bytes = readFileSync(path.join(home, "checkout-vault", file)).toString("latin1");
      expect(bytes).not.toContain(CARD);
      expect(bytes).not.toContain("Ada Lovelace");
    }
    expect((await store.readCard(summary.id))?.number).toBe(CARD);
    await store.removeCard(summary.id);
    expect(await store.listCards()).toEqual([]);

    const address = await store.saveAddress(ADDRESS);
    expect(address).toMatchObject({
      name: ADDRESS.name,
      city: ADDRESS.city,
      label: "Ada Lovelace, London",
    });
    expect(await store.listAddresses()).toHaveLength(1);
    await store.removeAddress(address.id);
    expect(await store.listAddresses()).toEqual([]);
  });
});

function expectSubmittedCardClaim(
  home: string,
  details: { merchant?: string; amountUsd?: number } = {},
) {
  const claimsFile = path.join(home, "checkout-vault", "claims.json");
  expect(JSON.parse(readFileSync(claimsFile, "utf8"))).toEqual({
    claims: [
      {
        id: expect.any(String),
        kind: "card",
        agentId: "agent-1",
        origin: "https://shop.example.com",
        status: "submitted",
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
        ...details,
      },
    ],
  });
}

describe("checkout vault service", () => {
  test("a saved card fills the checkout fields and records a submitted one-use claim", async () => {
    const h = harness({ now: () => new Date(2026, 11, 18) });
    const card = await h.store.saveCard({
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
    });
    const pending = h.service.request({
      context: h.context,
      kind: "card",
      url: h.state.url,
      merchant: "Acme",
      amountUsd: 42,
      reason: "to finish the order",
    });
    await h.requested();
    const requested = h.events.find((event) => event.type === "requested")!;
    expect(requested).toMatchObject({
      type: "requested",
      kind: "card",
      origin: "https://shop.example.com",
      merchant: "Acme",
      amountUsd: 42,
      savedCards: [expect.objectContaining({ id: card.id, last4: "4242" })],
    });
    expect(JSON.stringify(requested)).not.toContain(CARD);

    const result = await h.service.submit("agent-1", h.requestId(), {
      kind: "card",
      cardId: card.id,
      cvv: "123",
    });
    await expect(pending).resolves.toEqual(result);
    expect(result).toMatchObject({ status: "filled", kind: "card", via: "saved" });
    expect(h.fills().map((fill) => fill.value)).toEqual([
      CARD,
      "12",
      "2030",
      "Ada Lovelace",
      "123",
    ]);
    expect((h.events.find((event) => event.type === "resolved") as { state: string }).state).toBe(
      "filled",
    );
    expectSubmittedCardClaim(h.home, { merchant: "Acme", amountUsd: 42 });
  });

  test("a newly entered card can be saved without its CVV, and is encrypted", async () => {
    const h = harness({ now: () => new Date(2026, 11, 18) });
    const pending = h.service.request({ context: h.context, kind: "card", url: h.state.url });
    await h.requested();
    const result = await h.service.submit("agent-1", h.requestId(), {
      kind: "card",
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: "12",
      expYear: "2030",
      cvv: "987",
      save: true,
    });
    await expect(pending).resolves.toEqual(result);
    expect(result).toMatchObject({ status: "filled", via: "new" });
    const cards = await h.store.listCards();
    expect(cards).toHaveLength(1);
    const savedCard = await h.store.readCard(cards[0]!.id);
    expect(savedCard).toMatchObject({ number: CARD, holder: "Ada Lovelace" });
    expect(savedCard).not.toHaveProperty("cvv");
    expectSubmittedCardClaim(h.home);
    for (const file of readdirSync(path.join(h.home, "checkout-vault"))) {
      const bytes = readFileSync(path.join(h.home, "checkout-vault", file)).toString("latin1");
      expect(bytes).not.toContain(CARD);
    }
  });

  test("a partial fill is marked uncertain and never replayed", async () => {
    const h = harness({ failFillAtIndex: 2, now: () => new Date(2026, 11, 18) });
    const card = await h.store.saveCard({
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
    });
    const pending = h.service.request({ context: h.context, kind: "card", url: h.state.url });
    await h.requested();
    const result = await h.service.submit("agent-1", h.requestId(), {
      kind: "card",
      cardId: card.id,
      cvv: "123",
    });
    await expect(pending).resolves.toEqual(result);
    expect(result).toMatchObject({ status: "uncertain", via: "saved" });
    const claimsFile = path.join(h.home, "checkout-vault", "claims.json");
    expect(readFileSync(claimsFile, "utf8")).toContain('"status":"uncertain"');
    // The request is gone and a duplicate submit does nothing.
    await expect(
      h.service.submit("agent-1", h.requestId(), { kind: "card", cardId: card.id, cvv: "123" }),
    ).resolves.toBeNull();
  });

  test("a saved address fills shipping fields", async () => {
    const h = harness({ snapshot: ADDRESS_FORM });
    const address = await h.store.saveAddress(ADDRESS);
    const pending = h.service.request({ context: h.context, kind: "address", url: h.state.url });
    await h.requested();
    const result = await h.service.submit("agent-1", h.requestId(), {
      kind: "address",
      addressId: address.id,
    });
    await expect(pending).resolves.toEqual(result);
    expect(result).toMatchObject({ status: "filled", kind: "address", via: "saved" });
    expect(h.fills().map((fill) => fill.value)).toEqual([
      "Ada Lovelace",
      "12 Analytical Way",
      "London",
      "Greater London",
      "SW1A 1AA",
      "United Kingdom",
      "+44 20 7946 0000",
    ]);
  });

  test("a moved tab or a missing form fails before anything is filled", async () => {
    const h = harness();
    await h.store.saveCard({ number: CARD, holder: "Ada Lovelace", expMonth: 12, expYear: 2030 });
    const pending = h.service.request({ context: h.context, kind: "card", url: h.state.url });
    await h.requested();
    const card = (await h.store.listCards())[0]!;
    h.state.url = "https://other.example.com/checkout";
    const result = await h.service.submit("agent-1", h.requestId(), {
      kind: "card",
      cardId: card.id,
      cvv: "123",
    });
    await expect(pending).resolves.toEqual(result);
    expect(result).toMatchObject({ status: "failed", reason: "origin_mismatch" });
    expect(h.fills()).toEqual([]);
  });

  test("a second answer while the first is in flight fills only once", async () => {
    const h = harness({ now: () => new Date(2026, 11, 18) });
    const card = await h.store.saveCard({
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
    });
    const pending = h.service.request({ context: h.context, kind: "card", url: h.state.url });
    await h.requested();
    const answer = { kind: "card", cardId: card.id, cvv: "123" } as const;
    const [first, second] = await Promise.all([
      h.service.submit("agent-1", h.requestId(), answer),
      h.service.submit("agent-1", h.requestId(), answer),
    ]);
    expect(first).toMatchObject({ status: "filled" });
    expect(second).toBeNull();
    await expect(pending).resolves.toEqual(first);
    expect(h.fills()).toHaveLength(5);
  });

  test("dismissing while an answer is being read fills nothing", async () => {
    const h = harness({ now: () => new Date(2026, 11, 18) });
    const card = await h.store.saveCard({
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
    });
    const pending = h.service.request({ context: h.context, kind: "card", url: h.state.url });
    await h.requested();
    const submitted = h.service.submit("agent-1", h.requestId(), {
      kind: "card",
      cardId: card.id,
      cvv: "123",
    });
    await expect(h.service.cancel("agent-1", h.requestId())).resolves.toBe(true);
    await expect(submitted).resolves.toBeNull();
    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
    expect(h.fills()).toEqual([]);
    const claimsFile = path.join(h.home, "checkout-vault", "claims.json");
    expect(readFileSync(claimsFile, "utf8")).toContain('"status":"cancelled"');
  });

  test("dismissing cancels without filling", async () => {
    const h = harness();
    await h.store.saveCard({ number: CARD, holder: "Ada Lovelace", expMonth: 12, expYear: 2030 });
    const pending = h.service.request({ context: h.context, kind: "card", url: h.state.url });
    await h.requested();
    await expect(h.service.cancel("agent-1", h.requestId())).resolves.toBe(true);
    await expect(pending).resolves.toMatchObject({ status: "cancelled" });
    expect(h.fills()).toEqual([]);
  });
});

describe("checkout vault host prompt", () => {
  test("publishes saved summaries, strips form values and keeps the card open on invalid input", async () => {
    const home = createTempDirSync("amble-checkout-host-", { cleanup: "manual" });
    dirs.push(home);
    const prompts = new Map<string, AgentPermissionRequest>();
    const resolutions: AgentPermissionResponse[] = [];
    const manager = {
      getAgent: () => ({ provider: "claude" as never }),
      async publishSitePrompt(_agent: string, request: AgentPermissionRequest) {
        prompts.set(request.id, request);
      },
      async resolveSitePrompt(
        _agent: string,
        requestId: string,
        resolution: AgentPermissionResponse,
      ) {
        prompts.delete(requestId);
        resolutions.push(resolution);
      },
    };
    const store = createCheckoutVaultStore(home);
    const card = await store.saveCard({
      number: CARD,
      holder: "Ada Lovelace",
      expMonth: 12,
      expYear: 2030,
    });
    let fillCalls = 0;
    const broker = {
      async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
        if (input.command.command === "snapshot")
          return {
            requestId: "r",
            ok: true,
            result: {
              command: "snapshot",
              browserId: BROWSER_ID,
              url: "https://shop.example.com/pay",
              snapshot: CARD_FORM,
            },
          } as BrowserToolsResponsePayload;
        fillCalls += 1;
        return {
          requestId: "r",
          ok: true,
          result: { command: "fill", browserId: BROWSER_ID, ref: "@e1" },
        } as BrowserToolsResponsePayload;
      },
    };
    const service = new CheckoutVault({
      broker,
      store,
      claims: createClaimLedger(home),
      emit: createCheckoutPromptBridge(manager),
      hasPromptSurface: () => true,
    });
    const pending = service.request({
      context: { agentId: "agent-1", cwd: "/repo", browserId: BROWSER_ID },
      kind: "card",
      url: "https://shop.example.com/pay",
    });
    await vi.waitFor(() => expect(prompts.size).toBe(1));
    const [requestId, prompt] = [...prompts.entries()][0]!;
    expect(requestId.startsWith(CHECKOUT_REQUEST_PREFIX)).toBe(true);
    expect(
      (prompt.metadata as { ambleCheckoutVault: { savedCards: Array<{ last4: string }> } })
        .ambleCheckoutVault.savedCards[0]?.last4,
    ).toBe("4242");
    expect(JSON.stringify(prompt)).not.toContain(CARD);

    const invalid = await handleCheckoutPromptResponse({ service }, "agent-1", requestId, {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { cardId: card.id, cvv: "abc" },
    });
    expect(invalid).toMatchObject({ behavior: "deny" });
    expect(prompts.has(requestId)).toBe(true);
    expect(fillCalls).toBe(0);

    const answered = await handleCheckoutPromptResponse({ service }, "agent-1", requestId, {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { cardId: card.id, cvv: "123" },
    });
    expect(answered).toMatchObject({ behavior: "allow", selectedActionId: "submit" });
    expect(JSON.stringify(answered)).not.toContain("123");
    await expect(pending).resolves.toMatchObject({ status: "filled" });
    expect(resolutions).toEqual([{ behavior: "allow", selectedActionId: "submit" }]);

    // A late duplicate for the same id is still consumed here and never echoed with its input.
    const late = await handleCheckoutPromptResponse({ service }, "agent-1", requestId, {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { cardId: card.id, cvv: "123" },
    });
    expect(late).toEqual({ behavior: "allow", selectedActionId: "submit" });
  });
});
