import { expect, test, vi } from "vitest";
import { PreviewAuthenticationTransactions } from "./transactions.js";
const scope = {
  principalId: "direct:device-1",
  token: "lease-1",
  target: { workspaceId: "project", scriptName: "preview" },
};
const configuration = {
  fingerprint: "config-1",
  configuration: {
    version: 1 as const,
    providers: [
      {
        id: "google",
        label: "Google",
        scripts: ["preview"],
        launch: { origin: "https://auth.example.com", path: "/start" },
        completion: { mode: "event" as const, path: "/complete" },
      },
    ],
  },
};
function fixture() {
  const abort = new AbortController();
  let now = 0;
  const timers: (() => void)[] = [];
  const owner = new PreviewAuthenticationTransactions({
    now: () => now,
    schedule: (fn) => {
      timers.push(fn);
      return () => {};
    },
  });
  const begin = (extra = {}) =>
    owner.begin({
      scope,
      lease: abort.signal,
      intent: { providerId: "google", appAttemptId: "a".repeat(32) },
      configuration,
      ...extra,
    });
  return { owner, abort, begin, timers, setNow: (value: number) => (now = value) };
}
test("response duration counts down original deadline and idempotent polling never extends it", () => {
  const f = fixture();
  const first = f.begin();
  expect(first.remainingMs).toBe(180000);
  f.setNow(10000);
  const again = f.begin();
  expect(again.attemptId).toBe(first.attemptId);
  expect(again.remainingMs).toBe(170000);
  f.setNow(179999);
  expect(f.begin().remainingMs).toBe(1);
  f.owner.close();
});
test("same account devices and exact sibling leases cannot share authentication attempts", async () => {
  const f = fixture();
  const a = f.begin();
  const b = f.begin({
    scope: { ...scope, principalId: "direct:device-2", token: "lease-2" },
    intent: { providerId: "google", appAttemptId: "b".repeat(32) },
  });
  expect(a.attemptId).not.toBe(b.attemptId);
  expect(a.launchUrl).toBe(`https://auth.example.com/start?request=${"a".repeat(32)}`);
  const input = { scope, lease: f.abort.signal, attemptId: a.attemptId!, fingerprint: "config-1" };
  for (const wrong of [
    { ...scope, principalId: "direct:device-2" },
    { ...scope, token: "lease-2" },
    { ...scope, target: { workspaceId: "other", scriptName: "preview" } },
    { ...scope, renderId: "r" },
  ])
    expect(() => f.owner.status({ ...input, scope: wrong })).toThrow("PREVIEW_ACCESS_DENIED");
  const result = await f.owner.finish({ ...input, outcome: "returned" });
  expect(result.state).toBe("returned");
  expect(result.signal?.appAttemptId).toBe("a".repeat(32));
  await expect(f.owner.finish({ ...input, outcome: "returned" })).rejects.toThrow(
    "PREVIEW_AUTH_REPLAY",
  );
  f.owner.close();
});
test("configuration/runtime replacement, expiry and revocation reject late completion", async () => {
  for (const change of ["config", "lease", "expiry", "revoke"]) {
    const f = fixture();
    const a = f.begin();
    const input = {
      scope,
      lease: f.abort.signal,
      attemptId: a.attemptId!,
      fingerprint: "config-1",
      outcome: "returned" as const,
    };
    if (change === "config") input.fingerprint = "changed";
    if (change === "lease") input.lease = new AbortController().signal;
    if (change === "expiry") f.setNow(180000);
    if (change === "revoke") f.abort.abort();
    await expect(f.owner.finish(input)).rejects.toThrow();
    f.owner.close();
  }
});
test("cancel and overlapping delivery stay scoped and never authenticate the app", async () => {
  const f = fixture();
  const a = f.begin();
  const input = { scope, lease: f.abort.signal, attemptId: a.attemptId!, fingerprint: "config-1" };
  let settle!: () => void;
  const deliver = vi.fn(() => new Promise<void>((r) => (settle = r)));
  const pending = f.owner.finish({ ...input, outcome: "cancelled", deliver });
  await expect(f.owner.finish({ ...input, outcome: "returned" })).rejects.toThrow(
    "PREVIEW_AUTH_REPLAY",
  );
  settle();
  expect((await pending).signal?.outcome).toBe("cancelled");
  expect(deliver).toHaveBeenCalledOnce();
  f.owner.close();
});
test("idempotent begin is scoped to the exact live lease, configuration and document", () => {
  const f = fixture();
  const first = f.begin({ documentId: "d".repeat(32) });
  expect(f.begin({ documentId: "d".repeat(32) }).attemptId).toBe(first.attemptId);
  const next = f.begin({ documentId: "e".repeat(32) });
  expect(next.attemptId).not.toBe(first.attemptId);
  const changed = f.begin({
    documentId: "e".repeat(32),
    configuration: { ...configuration, fingerprint: "config-2" },
  });
  expect(changed.attemptId).not.toBe(next.attemptId);
  const replaced = f.begin({
    documentId: "e".repeat(32),
    configuration: { ...configuration, fingerprint: "config-2" },
    lease: new AbortController().signal,
  });
  expect(replaced.attemptId).not.toBe(changed.attemptId);
  f.owner.close();
});
test("delivery failure can retry, but expiry and retired viewers prevent completion", async () => {
  const f = fixture();
  const viewer = new AbortController();
  const first = f.begin({ viewer: viewer.signal });
  const input = {
    scope,
    lease: f.abort.signal,
    attemptId: first.attemptId!,
    fingerprint: "config-1",
  };
  await expect(
    f.owner.finish({
      ...input,
      outcome: "returned",
      deliver: async () => {
        throw new Error("delivery unavailable");
      },
    }),
  ).rejects.toThrow("delivery unavailable");
  expect(f.owner.status(input).state).toBe("pending");
  const delivered = await f.owner.finish({ ...input, outcome: "returned" });
  expect(delivered.state).toBe("returned");
  f.timers[0]();
  expect(f.owner.status(input).state).toBe("returned");
  viewer.abort();
  expect(() => f.owner.status(input)).toThrow("PREVIEW_ACCESS_DENIED");
  const pending = f.begin();
  const late = { ...input, attemptId: pending.attemptId! };
  await expect(
    f.owner.finish({
      ...late,
      outcome: "returned",
      deliver: async () => {
        f.setNow(180000);
      },
    }),
  ).rejects.toThrow("PREVIEW_AUTH_EXPIRED");
  expect(f.owner.status(late).state).toBe("expired");
  f.owner.close();
});

test("expiry cancels delayed delivery before its app event or navigation, retaining terminal receipt", async () => {
  for (const outcome of ["returned", "cancelled"] as const) {
    const f = fixture();
    const a = f.begin();
    const input = {
      scope,
      lease: f.abort.signal,
      attemptId: a.attemptId!,
      fingerprint: "config-1",
    };
    let release!: () => void;
    let effects = 0;
    let aborted = false;
    const pending = f.owner.finish({
      ...input,
      outcome,
      deliver: async (_signal, guard) => {
        guard.signal.addEventListener("abort", () => {
          aborted = true;
        });
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        guard.assertCurrent();
        effects++;
      },
    });
    f.setNow(180000);
    f.timers[0]();
    release();
    await expect(pending).rejects.toThrow("PREVIEW_AUTH_EXPIRED");
    expect(aborted).toBe(true);
    expect(effects).toBe(0);
    expect(f.owner.status(input).state).toBe("expired");
    f.setNow(180001);
    expect(f.begin().state).toBe("pending");
    f.owner.close();
  }
});
