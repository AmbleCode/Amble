import { describe, expect, test, vi } from "vitest";
import { closeGamepad, createGamepadHostForEngine, engineGamepadOption } from "./engine-link.js";
import { FakeGamepadInjector } from "./fake-injector.js";
import type { ViGEmBackend } from "./vigem-injector.js";

const backend = (available: boolean): ViGEmBackend => ({
  rumble: true,
  available: () => Promise.resolve(available),
  createInjector: () => new FakeGamepadInjector(),
});

describe("gamepad link for the stream host", () => {
  test("does not exist off Windows or without native input", () => {
    for (const platform of ["darwin", "linux"] as const)
      expect(
        createGamepadHostForEngine({
          platform,
          nativeInputAllowed: true,
          backend: backend(true),
          authorized: () => true,
        }),
      ).toBeUndefined();
    expect(
      createGamepadHostForEngine({
        platform: "win32",
        nativeInputAllowed: false,
        backend: backend(true),
        authorized: () => true,
      }),
    ).toBeUndefined();
  });

  test("with no driver the host never answers a probe, so today's behaviour is unchanged", async () => {
    const link = createGamepadHostForEngine({
      platform: "win32",
      nativeInputAllowed: true,
      backend: backend(false),
      authorized: () => true,
    })!;
    const send = vi.fn();
    link.message("s", { type: "gamepad-probe" }, send);
    await Promise.resolve();
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();
    link.close();
  });

  test("with a driver it answers support, including rumble", async () => {
    const link = createGamepadHostForEngine({
      platform: "win32",
      nativeInputAllowed: true,
      backend: backend(true),
      authorized: () => true,
    })!;
    const send = vi.fn();
    link.message("s", { type: "gamepad-probe" }, send);
    await Promise.resolve();
    await Promise.resolve();
    expect(JSON.parse(send.mock.calls[0]![0] as string)).toEqual({
      type: "gamepad-support",
      available: true,
      slots: 4,
      rumble: true,
    });
    link.close();
  });

  test("the engine option is empty when there is no link", () => {
    expect(engineGamepadOption(undefined)).toEqual({});
    expect(() => closeGamepad(undefined)).not.toThrow();
  });
});
