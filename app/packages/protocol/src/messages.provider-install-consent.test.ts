import { expect, test } from "vitest";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

test("start accepts the optional consent flag and an older request without it", () => {
  const base = { type: "provider.install.start.request", requestId: "r", providerId: "codex" };
  expect(SessionInboundMessageSchema.safeParse(base).success).toBe(true);
  expect(SessionInboundMessageSchema.safeParse({ ...base, consentCapable: true }).success).toBe(
    true,
  );
  expect(SessionInboundMessageSchema.safeParse({ ...base, consentCapable: "yes" }).success).toBe(
    false,
  );
});

test("consent accepts only a fixed provider and allow or deny", () => {
  const base = { type: "provider.install.consent.request", requestId: "r", providerId: "codex" };
  for (const decision of ["allow", "deny"])
    expect(SessionInboundMessageSchema.safeParse({ ...base, decision }).success).toBe(true);
  for (const bad of [
    { ...base, decision: "maybe" },
    { ...base, providerId: "../x", decision: "allow" },
    { ...base, decision: "allow", command: "node" },
    { type: base.type, requestId: "r", decision: "allow" },
  ])
    expect(SessionInboundMessageSchema.safeParse(bad).success).toBe(false);
});

test("a job with runtime and consent parses, and one without them still does", () => {
  const job = {
    providerId: "codex",
    serverId: "s",
    phase: "installing",
    message: "Waiting",
    code: null,
  };
  const parse = (extra: object) =>
    SessionOutboundMessageSchema.safeParse({
      type: "provider.install.consent.response",
      payload: { requestId: "r", recipes: [], job: { ...job, ...extra } },
    });
  expect(parse({}).success).toBe(true);
  expect(
    parse({
      runtime: { source: "too-old", nodeVersion: "18.0.0", npmVersion: null },
      consent: { kind: "node-install", secondsLeft: 600 },
    }).success,
  ).toBe(true);
  expect(parse({ consent: { kind: "other", secondsLeft: 1 } }).success).toBe(false);
});
