import { describe, expect, it, vi } from "vitest";
import { APP_LOCK_GRACE_MS, createAppLock } from "./controller";

function setup(options: { saved?: boolean; canAuthenticate?: boolean; passes?: boolean } = {}) {
  let time = 1_000;
  const device = {
    canAuthenticate: vi.fn(async () => options.canAuthenticate ?? true),
    authenticate: vi.fn(async () => options.passes ?? true),
  };
  const storage = {
    read: vi.fn(async () => options.saved ?? false),
    write: vi.fn(async () => undefined),
  };
  const lock = createAppLock({ device, storage, now: () => time });
  return { lock, device, storage, advance: (ms: number) => (time += ms) };
}

describe("app lock", () => {
  it("starts locked when it was on, and opens after authentication", async () => {
    const { lock, device } = setup({ saved: true });
    await lock.load();
    expect(lock.getState()).toMatchObject({ loaded: true, locked: true });
    await lock.unlock("Unlock");
    expect(device.authenticate).toHaveBeenCalledWith("Unlock");
    expect(lock.getState().locked).toBe(false);
  });

  it("stays locked when authentication fails", async () => {
    const { lock } = setup({ saved: true, passes: false });
    await lock.load();
    await lock.unlock("Unlock");
    expect(lock.getState()).toMatchObject({ locked: true, authenticating: false });
  });

  it("opens a phone that no longer has any screen lock", async () => {
    const { lock, device } = setup({ saved: true, canAuthenticate: false });
    await lock.load();
    await lock.unlock("Unlock");
    expect(lock.getState().locked).toBe(false);
    expect(device.authenticate).not.toHaveBeenCalled();
  });

  it("locks when the setting cannot be read", async () => {
    const { lock, storage } = setup();
    storage.read.mockRejectedValue(new Error("keystore"));
    await lock.load();
    expect(lock.getState().locked).toBe(true);
  });

  it("locks again only after being away for the grace period", async () => {
    const { lock, advance } = setup({ saved: true });
    await lock.load();
    await lock.unlock("Unlock");
    lock.enteredBackground();
    advance(APP_LOCK_GRACE_MS - 1);
    lock.becameActive();
    expect(lock.getState().locked).toBe(false);
    lock.enteredBackground();
    advance(APP_LOCK_GRACE_MS);
    lock.becameActive();
    expect(lock.getState().locked).toBe(true);
  });

  it("needs authentication to turn on or off, and a screen lock to exist", async () => {
    const on = setup();
    await on.lock.load();
    await expect(on.lock.setEnabled(true, "On")).resolves.toBe("changed");
    expect(on.storage.write).toHaveBeenCalledWith(true);
    expect(on.lock.getState()).toMatchObject({ enabled: true, locked: false });

    const refused = setup({ saved: true, passes: false });
    await refused.lock.load();
    await expect(refused.lock.setEnabled(false, "Off")).resolves.toBe("refused");
    expect(refused.storage.write).not.toHaveBeenCalled();

    const bare = setup({ canAuthenticate: false });
    await bare.lock.load();
    await expect(bare.lock.setEnabled(true, "On")).resolves.toBe("unavailable");
  });
});
