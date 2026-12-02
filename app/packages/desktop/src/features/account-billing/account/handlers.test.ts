import { expect, test, vi } from "vitest";
import { AccountController } from "./controller.js";
import { createAccountHandler, createAccountPasswordHandler } from "./handlers.js";
import { publicAccountStatus } from "./status.js";

function fixture() {
  const controller = new AccountController({
    client: null,
    storage: { read: vi.fn(), write: vi.fn() },
  });
  return { controller, handler: createAccountHandler(controller, (event) => event === "trusted") };
}
test("account IPC denies guests before inspecting their payload", async () => {
  const { handler } = fixture();
  const input = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("payload inspected");
      },
    },
  );
  await expect(handler("guest", input)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
test("account IPC exposes status only and rejects arbitrary URLs, tokens and authority fields", async () => {
  const { handler, controller } = fixture();
  const spy = vi.spyOn(controller, "startEmail");
  for (const input of [
    { action: "status", accessToken: "forged" },
    { action: "status", value: "secret" },
    { action: "startEmail", value: "a@example.test", role: "owner" },
    { action: "startEmail", value: "invalid" },
    { action: "verifyEmail", value: "not-a-code" },
    { action: "fetch", value: "https://attacker.test" },
    { action: "signInWithProvider", value: "unknown" },
  ])
    await expect(handler("trusted", input)).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
  expect(spy).not.toHaveBeenCalled();
  expect(await handler("trusted", { action: "status" })).toEqual(controller.status());
});

test("GitHub, Google and Apple provider actions are enabled through trusted IPC", async () => {
  const { handler, controller } = fixture();
  const provider = vi.spyOn(controller, "signInWithProvider");
  const cancel = vi.spyOn(controller, "cancelSignIn");
  await handler("trusted", { action: "signInWithProvider", value: "github" });
  await handler("trusted", { action: "signInWithProvider", value: "google" });
  await expect(handler("guest", { action: "signInWithProvider", value: "apple" })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  await handler("trusted", { action: "signInWithProvider", value: "apple" });
  await handler("trusted", { action: "cancelSignIn" });
  expect(provider.mock.calls).toEqual([["github"], ["google"], ["apple"]]);
  expect(cancel).toHaveBeenCalledOnce();
});
test("account IPC delegates bounded email/code operations to the private controller", async () => {
  const { handler, controller } = fixture();
  const start = vi.spyOn(controller, "startEmail");
  const verify = vi.spyOn(controller, "verifyEmail");
  const out = vi.spyOn(controller, "signOut");
  await handler("trusted", { action: "startEmail", value: "user@example.test" });
  await handler("trusted", { action: "verifyEmail", value: "123456" });
  await handler("trusted", { action: "signOut" });
  expect(start).toHaveBeenCalledWith("user@example.test");
  expect(verify).toHaveBeenCalledWith("123456");
  expect(out).toHaveBeenCalledOnce();
});

test("password IPC validates bounded credentials and delegates once to the controller", async () => {
  const { controller } = fixture();
  const handler = createAccountPasswordHandler(controller, (event) => event === "trusted");
  const signIn = vi.spyOn(controller, "signInWithPassword").mockResolvedValue(controller.status());
  await expect(
    handler("guest", { email: "user@example.test", password: "fixture-password" }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  for (const input of [
    { email: "invalid", password: "fixture-password" },
    { email: "user@example.test", password: "" },
    { email: "user@example.test", password: "x".repeat(1025) },
    { email: "user@example.test", password: "fixture-password", token: "forged" },
    { email: "user@example.test" },
    { password: "fixture-password" },
    { email: "user@example.test", password: { value: "fixture-password" } },
  ])
    await expect(handler("trusted", input)).rejects.toThrow(/^ACCOUNT_(EMAIL|PASSWORD|REQUEST)_/);
  expect(signIn).not.toHaveBeenCalled();
  await handler("trusted", { email: "user@example.test", password: "fixture-password" });
  expect(signIn).toHaveBeenCalledWith("user@example.test", "fixture-password");
});

test("a connected provider sign-in raises the app through the owner callback", async () => {
  const { controller } = fixture();
  const onProviderSignedIn = vi.fn();
  const handler = createAccountHandler(
    controller,
    (event) => event === "trusted",
    () => {},
    onProviderSignedIn,
  );
  const connected = publicAccountStatus({
    phase: "connected",
    user: { id: "11111111-1111-4111-8111-111111111111" },
  });
  const provider = vi.spyOn(controller, "signInWithProvider").mockResolvedValue(connected);
  expect(await handler("trusted", { action: "signInWithProvider", value: "github" })).toEqual(
    connected,
  );
  expect(onProviderSignedIn).toHaveBeenCalledOnce();

  provider.mockResolvedValue(publicAccountStatus({ phase: "signing-in" }));
  await handler("trusted", { action: "signInWithProvider", value: "google" });
  expect(onProviderSignedIn).toHaveBeenCalledOnce();

  provider.mockRejectedValue(new Error("ACCOUNT_AUTH_FAILED"));
  await expect(
    handler("trusted", { action: "signInWithProvider", value: "apple" }),
  ).rejects.toThrow("ACCOUNT_AUTH_FAILED");
  expect(onProviderSignedIn).toHaveBeenCalledOnce();

  await handler("trusted", { action: "cancelSignIn" });
  expect(onProviderSignedIn).toHaveBeenCalledOnce();
});

test("withdrawal runs only for a trusted fully validated sign-out, before credentials retire", async () => {
  const { controller } = fixture();
  const order: string[] = [];
  const beforeSignOut = vi.fn(() => {
    order.push("withdraw");
  });
  vi.spyOn(controller, "signOut").mockImplementation(async () => {
    order.push("signOut");
    return controller.status();
  });
  const handler = createAccountHandler(controller, (event) => event === "trusted", beforeSignOut);
  const unreadable = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("payload inspected");
      },
    },
  );
  await expect(handler("guest", unreadable)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  for (const input of [
    { action: "signOut", value: "forged" },
    { action: "signOut", userId: "forged" },
    { action: "unknown" },
  ])
    await expect(handler("trusted", input)).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
  for (const input of [
    { action: "status" },
    { action: "cancelSignIn" },
    { action: "startEmail", value: "user@example.test" },
    { action: "signInWithProvider", value: "github" },
  ])
    await handler("trusted", input);
  expect(beforeSignOut).not.toHaveBeenCalled();
  await handler("trusted", { action: "signOut" });
  expect(order).toEqual(["withdraw", "signOut"]);
});
