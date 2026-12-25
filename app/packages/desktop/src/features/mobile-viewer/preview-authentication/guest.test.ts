import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";
import { PreviewAuthDispatchPermits } from "./dispatch-permits.js";
import { PreviewGuestAuthentication } from "./guest.js";

const origin = "http://127.0.0.1:4321";
const request = "a".repeat(32);
const marker = `${origin}/__amble/preview-auth/start?provider=google&request=${request}`;
function fixture() {
  const events: unknown[] = [];
  const navigations: string[] = [];
  const permits = new PreviewAuthDispatchPermits();
  let document: Record<string, unknown> = { dispatchEvent: (event: unknown) => events.push(event) };
  let delayNext = false;
  let queued: (() => void) | undefined;
  const guest = {
    getURL: () => origin,
    loadURL: vi.fn(async () => undefined),
    executeJavaScript: vi.fn((script: string) => {
      const execute = () =>
        runInNewContext(script, {
          window: document,
          location: { origin, assign: (url: string) => navigations.push(url) },
          Date,
          CustomEvent: class {
            constructor(
              public type: string,
              public options: unknown,
            ) {}
          },
        });
      if (!delayNext) return Promise.resolve(execute());
      delayNext = false;
      return new Promise<unknown>((resolve) => {
        queued = () => resolve(execute());
      });
    }),
  };
  const gate = { consume: (ticket: unknown) => permits.consume(guest, ticket) };
  document.__amblePreviewAuthDispatch = gate;
  const owner = new PreviewGuestAuthentication(guest, origin, {
    issue: (assert) => permits.issue(guest, assert),
    close: () => permits.retire(guest),
  });
  return {
    owner,
    guest,
    events,
    navigations,
    delay: () => {
      delayNext = true;
    },
    settle: () => queued!(),
    replace: () => {
      document = {
        dispatchEvent: (event: unknown) => events.push(event),
        __amblePreviewAuthDispatch: gate,
      };
      owner.documentChanged();
    },
  };
}
test("a main-frame marker retains the document and emits only the declared return signal", async () => {
  const f = fixture();
  expect(f.owner.intercept(marker, false)).toBe(false);
  expect(f.owner.intercept(marker)).toBe(true);
  const intent = await f.owner.intent();
  expect(intent).toMatchObject({ providerId: "google", appAttemptId: request });
  await f.owner.complete({
    version: 1,
    appAttemptId: request,
    documentId: intent!.documentId,
    deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
    outcome: "returned",
    completion: { mode: "event", path: "/auth/complete" },
  });
  expect(f.events).toEqual([
    {
      type: "amble:preview-auth",
      options: {
        detail: {
          version: 1,
          appAttemptId: request,
          outcome: "returned",
          completionPath: "/auth/complete",
        },
      },
    },
  ]);
  expect(f.guest.loadURL).not.toHaveBeenCalled();
  expect(await f.owner.intent()).toBeNull();
});
test("queued completion cannot reach a same-origin replacement document", async () => {
  const f = fixture();
  f.owner.intercept(marker);
  const intent = await f.owner.intent();
  f.delay();
  const completion = f.owner.complete({
    version: 1,
    appAttemptId: request,
    documentId: intent!.documentId,
    deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
    outcome: "cancelled",
    completion: { mode: "event", path: "/complete" },
  });
  await vi.waitFor(() => expect(f.guest.executeJavaScript).toHaveBeenCalledTimes(2));
  f.replace();
  f.settle();
  await expect(completion).rejects.toThrow("PREVIEW_AUTH_CHANGED");
  expect(f.events).toEqual([]);
});
test("late capture cannot poison a replacement document's future sign-in", async () => {
  const f = fixture();
  f.delay();
  f.owner.intercept(marker);
  f.replace();
  f.settle();
  expect(await f.owner.intent()).toBeNull();
  f.owner.intercept(marker.replace(request, "b".repeat(32)));
  const next = await f.owner.intent();
  expect(next?.appAttemptId).toBe("b".repeat(32));
  await f.owner.complete({
    version: 1,
    appAttemptId: next!.appAttemptId,
    documentId: next!.documentId,
    deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
    outcome: "returned",
    completion: { mode: "event", path: "/complete" },
  });
  expect(f.events).toHaveLength(1);
});
test("navigation, malformed markers, close and mismatched document signals fail closed", async () => {
  const f = fixture();
  f.owner.intercept(marker);
  const first = await f.owner.intent();
  await expect(
    f.owner.complete({
      version: 1,
      appAttemptId: request,
      documentId: "z".repeat(32),
      deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
      outcome: "returned",
      completion: { mode: "event", path: "/complete" },
    }),
  ).rejects.toThrow("PREVIEW_AUTH_CHANGED");
  f.owner.intercept(`${marker}&url=https://evil.example`);
  expect(await f.owner.intent()).toBeNull();
  f.owner.intercept(marker);
  f.replace();
  expect(await f.owner.intent()).toBeNull();
  f.owner.intercept(marker);
  await f.owner.intent();
  await f.owner.complete({
    version: 1,
    appAttemptId: request,
    deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
    outcome: "cancelled",
    completion: { mode: "navigate", path: "/complete" },
  });
  expect(f.navigations).toEqual([`${origin}/complete?request=${request}&outcome=cancelled`]);
  expect(f.guest.loadURL).not.toHaveBeenCalled();
  f.owner.close();
  expect(f.owner.intercept(marker)).toBe(false);
  expect(first).not.toBeNull();
});

for (const mode of ["event", "navigate"] as const) {
  test(`queued ${mode} completion expired before dispatch produces zero effects and permits fresh auth`, async () => {
    const f = fixture();
    const started = Date.now();
    f.owner.intercept(marker);
    const intent = await f.owner.intent();
    f.delay();
    const pending = f.owner.complete({
      version: 1,
      appAttemptId: request,
      documentId: intent!.documentId,
      outcome: "returned",
      deadline: { issuedAt: started, expiresAt: started + 1000 },
      completion: { mode, path: "/complete" },
    });
    await vi.waitFor(() => expect(f.guest.executeJavaScript).toHaveBeenCalledTimes(2));
    const clock = vi.spyOn(Date, "now").mockReturnValue(started + 1000);
    try {
      f.settle();
      await expect(pending).rejects.toThrow("PREVIEW_AUTH_EXPIRED");
    } finally {
      clock.mockRestore();
    }
    expect(f.events).toHaveLength(0);
    expect(f.navigations).toHaveLength(0);
    f.owner.intercept(marker.replace(request, "b".repeat(32)));
    const next = await f.owner.intent();
    await f.owner.complete({
      version: 1,
      appAttemptId: next!.appAttemptId,
      documentId: next!.documentId,
      outcome: "returned",
      deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 1000 },
      completion: { mode: "event", path: "/complete" },
    });
    expect(f.events).toHaveLength(1);
  });
  test(`queued ${mode} completion revalidates the exact owner at dispatch`, async () => {
    const f = fixture();
    let current = true;
    f.owner.intercept(marker);
    const intent = await f.owner.intent();
    f.delay();
    const pending = f.owner.complete(
      {
        version: 1,
        appAttemptId: request,
        documentId: intent!.documentId,
        outcome: "returned",
        deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 1000 },
        completion: { mode, path: "/complete" },
      },
      {
        assertCurrent() {
          if (!current) throw new Error("PREVIEW_AUTH_CHANGED");
        },
      },
    );
    await vi.waitFor(() => expect(f.guest.executeJavaScript).toHaveBeenCalledTimes(2));
    current = false;
    f.settle();
    await expect(pending).rejects.toThrow("PREVIEW_AUTH_CHANGED");
    expect(f.events).toHaveLength(0);
    expect(f.navigations).toHaveLength(0);
  });
}
