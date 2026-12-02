import { describe, expect, test, vi } from "vitest";

import { BoundedLockObservation } from "./observation.js";
import { LOCKED_HOST_DENIED_CODE, LockedHostRefusedError, LockedHostService } from "./service.js";

function createService(options: { enabled: boolean; now?: () => number; maxAgeMs?: number }) {
  const observation = new BoundedLockObservation(
    options.now ?? (() => 1_000),
    options.maxAgeMs ?? 60_000,
  );
  const service = new LockedHostService({
    readEnabled: () => options.enabled,
    observation,
  });
  return { service, observation };
}

describe("LockedHostService", () => {
  test("OFF + observed locked + remote refuses and runs no provider work", () => {
    const { service } = createService({ enabled: false });
    service.observe({ locked: true, observedAt: 1_000 });
    const providerWork = vi.fn();
    const attempt = () => {
      service.admitRemotePrompt(true);
      providerWork();
    };
    expect(attempt).toThrow(LockedHostRefusedError);
    expect(providerWork).not.toHaveBeenCalled();
    try {
      attempt();
    } catch (error) {
      expect(error).toBeInstanceOf(LockedHostRefusedError);
      expect((error as LockedHostRefusedError).code).toBe(LOCKED_HOST_DENIED_CODE);
    }
    expect(providerWork).not.toHaveBeenCalled();
  });

  test("ON + observed locked + remote is admitted and forced unattended", () => {
    const { service } = createService({ enabled: true });
    service.observe({ locked: true, observedAt: 1_000 });
    expect(service.admitRemotePrompt(true)).toEqual({
      enabled: true,
      locked: true,
      unattended: true,
    });
  });

  test("local (non-remote) callers are never gated or forced unattended", () => {
    const { service } = createService({ enabled: false });
    service.observe({ locked: true, observedAt: 1_000 });
    expect(service.admitRemotePrompt(false)).toEqual({
      enabled: false,
      locked: true,
      unattended: false,
    });
    expect(service.state()).toEqual({ enabled: false, locked: true, observedAt: 1_000 });
  });

  test("an unobserved host is not treated as locked", () => {
    const { service } = createService({ enabled: false });
    expect(service.admitRemotePrompt(true).locked).toBe(false);
    expect(service.state()).toEqual({ enabled: false, locked: false, observedAt: null });
  });

  test("a stale observation reads as not locked", () => {
    let now = 1_000;
    const { service } = createService({ enabled: false, now: () => now, maxAgeMs: 60_000 });
    service.observe({ locked: true, observedAt: 1_000 });
    expect(service.state().locked).toBe(true);
    now = 1_000 + 60_001;
    expect(service.state()).toEqual({ enabled: false, locked: false, observedAt: null });
    expect(service.admitRemotePrompt(true).locked).toBe(false);
  });

  test("a future-dated observation is treated as untrusted", () => {
    const { service } = createService({ enabled: false, now: () => 1_000 });
    service.observe({ locked: true, observedAt: 5_000 });
    expect(service.state().locked).toBe(false);
  });

  test("desktop capture follows the host opt-in while remote input stays blocked until unlock", () => {
    let enabled = false;
    let now = 1_000;
    const observation = new BoundedLockObservation(() => now, 60_000);
    const service = new LockedHostService({ readEnabled: () => enabled, observation });
    expect(service.allowsRemoteDesktop(true)).toBe(true);
    service.observe({ locked: true, observedAt: now });
    expect(service.allowsRemoteDesktop(true)).toBe(false);
    expect(service.allowsRemoteDesktopInput(true)).toBe(false);
    expect(service.allowsRemoteDesktop(false)).toBe(true);
    expect(service.allowsRemoteDesktopInput(false)).toBe(true);
    enabled = true;
    expect(service.allowsRemoteDesktop(true)).toBe(true);
    expect(service.allowsRemoteDesktopInput(true)).toBe(false);
    enabled = false;
    now += 60_001;
    expect(service.state().locked).toBe(false);
    expect(service.allowsRemoteDesktop(true)).toBe(false);
    service.observe({ locked: false, observedAt: now });
    expect(service.allowsRemoteDesktop(true)).toBe(true);
    expect(service.allowsRemoteDesktopInput(true)).toBe(true);
  });
});

test("Mac desktop consent is independent, live, latched across stale observations and absent from legacy wire state", () => {
  let desktopEnabled = false;
  let now = 1000;
  const service = new LockedHostService({
    readEnabled: () => true,
    readDesktopEnabled: () => desktopEnabled,
    observation: new BoundedLockObservation(() => now, 60_000),
  });
  service.observe({ locked: true, observedAt: now });
  expect(service.allowsRemoteDesktop(true)).toBe(false);
  expect(service.allowsRemoteDesktopInput(true)).toBe(false);
  expect(service.ownerState()).toMatchObject({ enabled: true, desktopEnabled: false });
  expect(service.state()).not.toHaveProperty("desktopEnabled");
  desktopEnabled = true;
  expect(service.allowsRemoteDesktop(true)).toBe(true);
  expect(service.allowsRemoteDesktopInput(true)).toBe(true);
  desktopEnabled = false;
  now += 60_001;
  expect(service.state().locked).toBe(false);
  expect(service.allowsRemoteDesktop(true)).toBe(false);
  expect(service.allowsRemoteDesktopInput(true)).toBe(false);
  service.observe({ locked: false, observedAt: now });
  expect(service.allowsRemoteDesktopInput(true)).toBe(true);
});

test("desktop consent does not authorize remote agent prompts", () => {
  const service = new LockedHostService({
    readEnabled: () => false,
    readDesktopEnabled: () => true,
    observation: new BoundedLockObservation(() => 1000, 60_000),
  });
  service.observe({ locked: true, observedAt: 1000 });
  expect(service.allowsRemoteDesktopInput(true)).toBe(true);
  expect(() => service.admitRemotePrompt(true)).toThrow(LockedHostRefusedError);
});
