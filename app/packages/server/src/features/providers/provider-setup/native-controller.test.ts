import { expect, test, vi } from "vitest";
import { NativeAccountController } from "./native-controller.js";
import type { NativeAccountSetupStatus } from "./native-account.js";

test("device challenge survives polling and clears after native login proof completes", async () => {
  const controller = new NativeAccountController();
  let status: NativeAccountSetupStatus = {
    auth: "required",
    accountService: "openai-codex",
    accountServices: [{ id: "openai-codex", label: "Codex" }],
  };
  let complete!: (result: NativeAccountSetupStatus) => void;
  const proof = vi.fn();
  const cancel = vi.fn(async () => {});
  const input = {
    provider: "fixture",
    action: "login" as "login" | "check",
    state: {
      installed: true,
      auth: "unknown" as const,
      login: "idle" as const,
      canLogin: false,
      instructions: "",
    },
    create: () => ({
      check: async () => status,
      login: () =>
        new Promise<NativeAccountSetupStatus>((resolve) => {
          complete = resolve;
        }),
      cancel,
    }),
    requireCurrent: () => {},
    onAuthenticated: proof,
  };
  expect((await controller.check(input))?.login).toBe("running");
  status = {
    ...status,
    verificationUrl: "https://auth.openai.com/codex/device",
    userCode: "ABCD-1234",
  };
  expect((await controller.check({ ...input, action: "check" }))?.userCode).toBe("ABCD-1234");
  status = { auth: "authenticated" };
  const polling = await controller.check({ ...input, action: "check" });
  expect(polling).toMatchObject({ auth: "required", login: "running", userCode: "ABCD-1234" });
  expect(proof).not.toHaveBeenCalled();
  complete({ auth: "authenticated" });
  await Promise.resolve();
  expect(proof).toHaveBeenCalledOnce();
  expect(await controller.check({ ...input, action: "check" })).toMatchObject({
    auth: "authenticated",
    login: "idle",
    userCode: undefined,
    verificationUrl: undefined,
  });
  controller.dispose();
  expect(cancel).toHaveBeenCalledOnce();
});

test("cancel rejects stale login proof and malformed device metadata", async () => {
  const controller = new NativeAccountController();
  let complete!: (result: NativeAccountSetupStatus) => void;
  const proof = vi.fn();
  const input = {
    provider: "fixture",
    action: "login" as const,
    state: {
      installed: true,
      auth: "unknown" as const,
      login: "idle" as const,
      canLogin: false,
      instructions: "",
    },
    create: () => ({
      check: async () => ({ auth: "required" as const }),
      login: () =>
        new Promise<NativeAccountSetupStatus>((resolve) => {
          complete = resolve;
        }),
      cancel: async () => {},
    }),
    requireCurrent: () => {},
    onAuthenticated: proof,
  };
  await controller.check(input);
  controller.cancel("fixture");
  complete({ auth: "authenticated" });
  await Promise.resolve();
  expect(proof).not.toHaveBeenCalled();
  await expect(
    controller.check({
      ...input,
      create: () => ({
        ...input.create(),
        check: async () => ({
          auth: "required",
          verificationUrl: "http://unsafe.test",
          userCode: "raw instructions",
        }),
      }),
    }),
  ).rejects.toThrow("PROVIDER_SETUP_FAILED");
  controller.dispose();
});
