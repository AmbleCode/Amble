import { describe, expect, it } from "vitest";
import {
  SongComputerPolicyRequestSchema,
  SongComputerPolicyResultSchema,
  SongComputerStatusSchema,
  isSongComputerPolicyRequest,
  SongComputerActionSchema,
  SongComputerJournalEntrySchema,
  SongComputerRequestSchema,
  SongComputerAutoReviewRequestSchema,
  SongComputerAutoReviewResultSchema,
  SongComputerLegacyAutoReviewResultSchema,
  SongComputerCallRequestSchema,
  AUTOREVIEW_LIMIT_PER_DAY_MAX,
  AUTOREVIEW_LIMIT_PER_HOUR_MAX,
  isSongComputerAutoReviewRequest,
} from "./song-computer.js";
const baseTarget = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
it("requires one-use snapshot identity for all browser input", () => {
  for (const action of [
    { action: "click", ref: "@e1" },
    { action: "type", ref: "@e1", text: "value" },
    { action: "key", key: "Enter" },
    { action: "scroll", deltaY: 10 },
  ]) {
    expect(SongComputerActionSchema.safeParse(action).success).toBe(false);
    expect(
      SongComputerActionSchema.safeParse({
        ...action,
        snapshotId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(true);
  }
});
it("bounds input, rejects credentialed URLs and never supports evaluate or unrestricted shell", () => {
  for (const url of ["file:///secret", "https://user:password@example.com/"])
    expect(SongComputerActionSchema.safeParse({ action: "navigate", url }).success).toBe(false);
  expect(
    SongComputerActionSchema.safeParse({ action: "navigate", url: "https://example.com/" }).success,
  ).toBe(true);
  expect(
    SongComputerActionSchema.safeParse({ action: "evaluate", function: "steal()" }).success,
  ).toBe(false);
  expect(
    SongComputerActionSchema.safeParse({ action: "shell", command: "unrestricted" }).success,
  ).toBe(false);
  expect(
    SongComputerActionSchema.safeParse({
      action: "type",
      ref: "@e1",
      text: "x".repeat(16001),
      snapshotId: "11111111-1111-4111-8111-111111111111",
    }).success,
  ).toBe(false);
});
it("owner grants require exact canonical targets, tab identity and revision", () => {
  expect(
    SongComputerRequestSchema.safeParse({
      ...baseTarget,
      action: "grant",
      browserId: "made-up",
      expectedRevision: 0,
    }).success,
  ).toBe(false);
  expect(
    SongComputerRequestSchema.safeParse({
      ...baseTarget,
      action: "grant",
      browserId: "11111111-1111-4111-8111-111111111111",
    }).success,
  ).toBe(false);
});
it("journal wire entries cannot carry commands, page content, input or credentials", () => {
  const entry = {
    ...baseTarget,
    id: "entry",
    action: "shell",
    actor: "agent",
    status: "succeeded",
    createdAt: 0,
    updatedAt: 1,
  };
  expect(SongComputerJournalEntrySchema.safeParse(entry).success).toBe(true);
  for (const key of ["command", "input", "content", "password", "url"])
    expect(SongComputerJournalEntrySchema.safeParse({ ...entry, [key]: "secret" }).success).toBe(
      false,
    );
});

describe("computer rules requests (ADR-0173)", () => {
  const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "/work" };
  const rules = [{ effect: "deny" as const, kinds: ["navigate" as const], pattern: "evil.com" }];

  it("accepts read, write, check and a standing removal, and recognizes them for routing", () => {
    for (const request of [
      { action: "policy_read", ...target },
      { action: "policy_write", ...target, expectedRevision: 0, policy: { rules } },
      {
        action: "policy_check",
        ...target,
        kind: "navigate",
        url: "https://a.com/",
        policy: { rules, defaultEffect: "deny", preview: true },
      },
      // COMPAT(botApprovalStanding, ADR-0160): additive.
      { action: "policy_revoke_standing", ...target, standingId: "s1" },
    ]) {
      expect(SongComputerPolicyRequestSchema.safeParse(request).success).toBe(true);
      expect(isSongComputerPolicyRequest(request)).toBe(true);
    }
    expect(isSongComputerPolicyRequest({ action: "status" })).toBe(false);
  });

  it("lists the Owner's saved answers as optional host-only fields", () => {
    const read = {
      type: "song_computer_policy",
      target,
      outcome: "read",
      policy: null,
      standing: [{ id: "s1", host: "example.com", verb: "click", kind: "send", createdAt: 1 }],
    };
    expect(SongComputerPolicyResultSchema.safeParse(read).success).toBe(true);
    // A payload with page content, typed text or a path is refused by the strict object.
    expect(
      SongComputerPolicyResultSchema.safeParse({
        ...read,
        standing: [{ ...read.standing[0], text: "secret" }],
      }).success,
    ).toBe(false);
    expect(
      SongComputerPolicyResultSchema.safeParse({
        ...read,
        standing: [{ ...read.standing[0], kind: "pay" }],
      }).success,
    ).toBe(false);
  });

  it("carries only the fields the engine has, and keeps the grant requests apart", () => {
    const write = { action: "policy_write", ...target, expectedRevision: 0 };
    expect(
      SongComputerPolicyRequestSchema.safeParse({ ...write, policy: { rules, mode: "dry-run" } })
        .success,
    ).toBe(false);
    expect(
      SongComputerPolicyRequestSchema.safeParse({
        ...write,
        policy: { rules: [{ ...rules[0], when: "page.host == 'x'" }] },
      }).success,
    ).toBe(false);
    expect(
      SongComputerPolicyRequestSchema.safeParse({
        ...write,
        policy: { rules: [{ ...rules[0], kinds: [] }] },
      }).success,
    ).toBe(false);
    expect(SongComputerRequestSchema.safeParse({ action: "policy_read", ...target }).success).toBe(
      false,
    );
  });

  it("the result is its own type, so a grant status reader never receives it", () => {
    const result = {
      type: "song_computer_policy",
      target,
      outcome: "check",
      decision: { effect: "deny", reason: "rule", ruleIndex: 0 },
    };
    expect(SongComputerPolicyResultSchema.safeParse(result).success).toBe(true);
    expect(SongComputerStatusSchema.safeParse(result).success).toBe(false);
  });
});

describe("auto-review actions (ADR-0160 Part B)", () => {
  const enable = {
    action: "autoreview_enable",
    ...baseTarget,
    provider: "claude",
    model: "claude-sonnet-4",
    acknowledgement: "I understand.",
  };
  it("are their own request type: the rules schema and the grant schema never accept them", () => {
    for (const request of [
      { action: "autoreview_read", ...baseTarget },
      enable,
      { action: "autoreview_disable", ...baseTarget },
      { action: "autoreview_kill", ...baseTarget },
      { action: "autoreview_guidance_check", ...baseTarget, text: "Ask before money." },
      { action: "autoreview_guidance_save", ...baseTarget, text: "Ask before money." },
      { action: "autoreview_replay", ...baseTarget, limit: 5 },
    ]) {
      expect(SongComputerAutoReviewRequestSchema.safeParse(request).success).toBe(true);
      expect(isSongComputerAutoReviewRequest(request)).toBe(true);
      expect(isSongComputerPolicyRequest(request)).toBe(false);
      expect(SongComputerPolicyRequestSchema.safeParse(request).success).toBe(false);
      expect(SongComputerRequestSchema.safeParse(request).success).toBe(false);
    }
  });

  it("a previous-release enable with limit fields still parses, and new fields stay optional", () => {
    expect(
      SongComputerAutoReviewRequestSchema.safeParse({
        action: "autoreview_enable",
        ...baseTarget,
        maxPerHour: 5,
        maxPerDay: 20,
      }).success,
    ).toBe(true);
    expect(
      SongComputerAutoReviewRequestSchema.safeParse({
        action: "autoreview_enable",
        ...baseTarget,
        provider: "claude",
        model: "m",
      }).success,
    ).toBe(true);
    for (const bad of [
      { ...enable, guidance: "x".repeat(2001) },
      { ...enable, maxPerHour: AUTOREVIEW_LIMIT_PER_HOUR_MAX + 1 },
      { ...enable, maxPerDay: AUTOREVIEW_LIMIT_PER_DAY_MAX + 1 },
      { ...enable, maxPerHour: 1.5 },
      { ...enable, extra: true },
      { action: "autoreview_replay", ...baseTarget, limit: 51 },
    ])
      expect(SongComputerAutoReviewRequestSchema.safeParse(bad).success).toBe(false);
  });

  it("the result is manual by default and carries the setting, models, guidance and decisions", () => {
    const result = {
      type: "song_computer_autoreview",
      target: baseTarget,
      outcome: "read",
      mode: "manual",
      enabled: false,
      setting: null,
      models: [{ provider: "claude", model: "m", label: "Claude · M" }],
      guidance: null,
      reading: null,
      replay: null,
      chainOk: true,
      recent: [],
    };
    expect(SongComputerAutoReviewResultSchema.safeParse(result).success).toBe(true);
    expect(
      SongComputerAutoReviewResultSchema.safeParse({
        ...result,
        mode: "smart",
        enabled: true,
        setting: { provider: "claude", model: "m", guidanceRevision: 1, enabledAt: 1 },
        recent: [
          {
            at: 1,
            event: "deny",
            kind: "other",
            digest: "a".repeat(64),
            reason: "The reviewer judged this action genuinely dangerous.",
            ownerAnswer: null,
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      SongComputerAutoReviewResultSchema.safeParse({ ...result, url: "https://x" }).success,
    ).toBe(false);
    expect(SongComputerPolicyResultSchema.safeParse(result).success).toBe(false);
    expect(SongComputerStatusSchema.safeParse(result).success).toBe(false);
    expect(
      SongComputerCallRequestSchema.safeParse({
        type: "song.computer.request",
        requestId: "r1",
        request: { action: "autoreview_read", ...baseTarget },
      }).success,
    ).toBe(true);
  });

  it("the legacy result is exactly what a previous-release client parses", () => {
    const legacy = {
      type: "song_computer_autoreview",
      target: baseTarget,
      outcome: "read",
      signedOff: false,
      setting: null,
      shadow: null,
      used: null,
      recent: [],
    };
    expect(SongComputerLegacyAutoReviewResultSchema.safeParse(legacy).success).toBe(true);
    expect(SongComputerAutoReviewResultSchema.safeParse(legacy).success).toBe(false);
  });
});
