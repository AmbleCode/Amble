import { describe, expect, it, vi } from "vitest";
import { createWakeAccountGate, type WakeAccountSession } from "./account-gate";

const SESSION: WakeAccountSession = { userId: "user-1", generation: 7 };

function gate(
  read: () => Promise<WakeAccountSession | null>,
  isCurrent: (userId: string, generation: number) => boolean = () => true,
) {
  return createWakeAccountGate({ read, isCurrent });
}

describe("wake account gate", () => {
  it("is signed out until a session is synced", async () => {
    const subject = gate(async () => null);
    expect(subject.signedIn()).toBe(false);
    await expect(subject.sync()).resolves.toBe(false);
    expect(subject.signedIn()).toBe(false);
  });

  it("exposes a synced signed-in session", async () => {
    const subject = gate(async () => SESSION);
    await expect(subject.sync()).resolves.toBe(true);
    expect(subject.signedIn()).toBe(true);
  });

  it("fails closed when the account owner read rejects", async () => {
    const subject = gate(async () => {
      throw new Error("ACCOUNT_NETWORK_UNAVAILABLE");
    });
    await expect(subject.sync()).resolves.toBe(false);
    expect(subject.signedIn()).toBe(false);
  });

  it("invalidates the cached snapshot when the account session is superseded", async () => {
    const isCurrent = vi.fn((userId: string, generation: number) => generation === 7);
    const subject = gate(async () => SESSION, isCurrent);
    await subject.sync();
    expect(subject.signedIn()).toBe(true);
    isCurrent.mockReturnValue(false);
    expect(subject.signedIn()).toBe(false);
  });

  it("clears and honours an aborted sync", async () => {
    const subject = gate(async () => SESSION);
    await subject.sync();
    subject.clear();
    expect(subject.signedIn()).toBe(false);

    const controller = new AbortController();
    controller.abort();
    await expect(subject.sync(controller.signal)).resolves.toBe(false);
    expect(subject.signedIn()).toBe(false);
  });

  it("does not restore a session when a pending read finishes after clear", async () => {
    let finish: ((session: WakeAccountSession) => void) | undefined;
    const subject = gate(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = subject.sync();
    subject.clear();
    finish?.(SESSION);
    await expect(pending).resolves.toBe(false);
    expect(subject.signedIn()).toBe(false);
  });

  it("keeps the newer session when an older read finishes last", async () => {
    let finishOld: ((session: WakeAccountSession) => void) | undefined;
    let reads = 0;
    const newer = { userId: "user-2", generation: 8 };
    const subject = gate(
      () => {
        reads += 1;
        if (reads === 1) {
          return new Promise((resolve) => {
            finishOld = resolve;
          });
        }
        return Promise.resolve(newer);
      },
      (userId) => userId === newer.userId,
    );
    const old = subject.sync();
    await expect(subject.sync()).resolves.toBe(true);
    finishOld?.(SESSION);
    await expect(old).resolves.toBe(true);
    expect(subject.signedIn()).toBe(true);
  });
});
