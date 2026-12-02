import { describe, expect, it } from "vitest";
import type { EventTriggerViewWire } from "@getpaseo/protocol/event-triggers";
import {
  classifyFailure,
  createRequest,
  daysLeft,
  draftError,
  draftFromView,
  emptyEventTriggerDraft,
  updateRequest,
  type EventTriggerDraft,
} from "./model";

const AGENT = "00000000-0000-4000-8000-0000000000b1";
const filled = (patch: Partial<EventTriggerDraft> = {}): EventTriggerDraft => ({
  ...emptyEventTriggerDraft(),
  name: "Deploy finished",
  instruction: "Check the deploy.",
  mode: "ask",
  source: "webhook",
  expiresInDays: 7,
  ...patch,
});
const vendorView: EventTriggerViewWire = {
  id: "t1",
  agentId: AGENT,
  name: "PR opened",
  instruction: "Summarize it.",
  mode: "act",
  source: {
    kind: "vendor",
    provider: "github",
    events: ["pull_request.opened"],
    filters: { repo: "a/b" },
    hasSecret: true,
  },
  state: "on",
  expiresAt: "2026-12-01T00:00:00.000Z",
  deliveries: 0,
  last: null,
};

describe("event trigger draft", () => {
  it("starts empty: no mode, source, expiry, event or filter is chosen", () => {
    const draft = emptyEventTriggerDraft();
    expect(draft).toEqual({
      name: "",
      instruction: "",
      mode: null,
      source: null,
      secret: "",
      events: [],
      filters: {},
      expiresInDays: null,
    });
    expect(createRequest(AGENT, draft)).toBeNull();
  });

  it("asks for each choice the Owner has not made, in order", () => {
    expect(draftError(emptyEventTriggerDraft())).toBe("errName");
    expect(draftError(filled({ instruction: " " }))).toBe("errInstruction");
    expect(draftError(filled({ mode: null }))).toBe("errMode");
    expect(draftError(filled({ source: null }))).toBe("errSource");
    expect(draftError(filled({ expiresInDays: null }))).toBe("errExpiry");
    expect(draftError(filled())).toBeNull();
  });

  it("refuses credential-shaped text and over-long text", () => {
    expect(draftError(filled({ instruction: "use Bearer abcdefghij1234" }))).toBe("errSecretText");
    expect(draftError(filled({ name: "x".repeat(81) }))).toBe("errTooLong");
    expect(draftError(filled({ instruction: "x".repeat(601) }))).toBe("errTooLong");
  });

  it("a vendor source needs a secret and at least one event; filters are cleaned", () => {
    const vendor = filled({ source: "github" });
    expect(draftError(vendor)).toBe("errSecret");
    expect(draftError({ ...vendor, secret: "short" })).toBe("errSecret");
    expect(draftError({ ...vendor, secret: "long-enough-secret" })).toBe("errEvents");
    const ready = {
      ...vendor,
      secret: "long-enough-secret",
      events: ["issues.opened"],
      filters: { repo: " a/b ", label: "  ", project: "ignored" },
    };
    expect(createRequest(AGENT, ready)).toEqual({
      action: "create",
      agentId: AGENT,
      name: "Deploy finished",
      instruction: "Check the deploy.",
      mode: "ask",
      expiresInDays: 7,
      source: {
        kind: "vendor",
        provider: "github",
        secret: "long-enough-secret",
        events: ["issues.opened"],
        // Only this provider's filters, trimmed, none empty.
        filters: { repo: "a/b" },
      },
    });
  });

  it("a webhook request carries no secret, events or filters", () => {
    expect(
      createRequest(AGENT, filled({ secret: "leftover-secret", events: ["x"] }))?.source,
    ).toEqual({
      kind: "webhook",
    });
  });

  it("editing starts from the view, never has a secret, and sends only what changed", () => {
    const draft = draftFromView(vendorView);
    expect(draft.secret).toBe("");
    expect(draft.expiresInDays).toBeNull();
    expect(updateRequest(vendorView, draft)).toEqual({ action: "update", id: "t1" });
    expect(
      updateRequest(vendorView, {
        ...draft,
        instruction: "Do more.",
        events: ["pull_request.opened", "issues.opened"],
        filters: { repo: "a/b", label: "ready" },
        expiresInDays: 14,
      }),
    ).toEqual({
      action: "update",
      id: "t1",
      instruction: "Do more.",
      events: ["pull_request.opened", "issues.opened"],
      filters: { repo: "a/b", label: "ready" },
      expiresInDays: 14,
    });
    expect(updateRequest(vendorView, { ...draft, events: [] })).toBeNull();
  });
});

describe("failures and time", () => {
  it("reads only a diagnostic code from an error", () => {
    expect(classifyFailure(new Error("EVENT_TRIGGER_DENIED"))).toEqual({
      kind: "denied",
      code: "EVENT_TRIGGER_DENIED",
    });
    expect(classifyFailure(new Error("EVENT_TRIGGER_REVIEW_REQUIRED")).kind).toBe("review");
    expect(classifyFailure(new Error("EVENT_TRIGGER_LIMIT")).kind).toBe("limit");
    expect(classifyFailure(new Error("EVENT_TRIGGER_EXPIRED")).kind).toBe("expired");
    expect(classifyFailure(new Error("boom with secret-1234")).code).toBe(
      "EVENT_TRIGGER_UNAVAILABLE",
    );
    expect(classifyFailure("anything").kind).toBe("failed");
  });
  it("counts whole days left and never goes negative", () => {
    const now = Date.parse("2026-11-23T00:00:00Z");
    expect(daysLeft("2026-11-25T00:00:01Z", now)).toBe(3);
    expect(daysLeft("2026-11-01T00:00:00Z", now)).toBe(0);
    expect(daysLeft("nope", now)).toBe(0);
  });
});
