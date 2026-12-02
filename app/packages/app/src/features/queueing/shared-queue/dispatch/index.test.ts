import { expect, test } from "vitest";
import { QueueDispatchCoordinator } from "./index";

test("manual and automatic sends share a claim for one host/conversation", () => {
  const dispatches = new QueueDispatchCoordinator();
  const release = dispatches.claim("host", "agent")!;
  expect(dispatches.claim("host", "agent")).toBeNull();
  expect(dispatches.deferDrain("host", "agent")).toBe(true);
  expect(dispatches.claim("host", "another-agent")).not.toBeNull();
  expect(dispatches.claim("another-host", "agent")).not.toBeNull();
  expect(release()).toBe(true);
  expect(release()).toBe(false);
  expect(dispatches.deferDrain("host", "agent")).toBe(false);
  expect(dispatches.claim("host", "agent")).not.toBeNull();
});

test("retiring a host clears its claims and an old release cannot unlock a new send", () => {
  const dispatches = new QueueDispatchCoordinator();
  const old = dispatches.claim("host", "agent")!;
  dispatches.clearHost("host");
  const current = dispatches.claim("host", "agent")!;
  expect(old()).toBe(false);
  expect(dispatches.claim("host", "agent")).toBeNull();
  expect(current()).toBe(false);
  expect(dispatches.claim("host", "agent")).not.toBeNull();
});

test("automatic failure is item/client/host/agent scoped and manual claims remain available", async () => {
  const dispatches = new QueueDispatchCoordinator();
  const client = {};
  const item = { id: "request", text: "preserve", attachments: [] };
  const failure = new Error("denied");
  await expect(
    dispatches.submitAutomatic("host", "agent", client, item, async () => {
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(true);
  expect(dispatches.isAutomaticBlocked("host", "agent", {}, item)).toBe(false);
  expect(dispatches.isAutomaticBlocked("host", "agent", client, { ...item })).toBe(false);
  expect(dispatches.isAutomaticBlocked("other", "agent", client, item)).toBe(false);
  expect(dispatches.isAutomaticBlocked("host", "other", client, item)).toBe(false);
  const manual = dispatches.claim("host", "agent");
  expect(manual).not.toBeNull();
  manual?.();
  dispatches.clearHost("host");
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(false);
});

test("a disposed host's late failed attempt cannot fence its new generation", async () => {
  const dispatches = new QueueDispatchCoordinator();
  const client = {};
  const item = {};
  let reject!: (error: Error) => void;
  const attempt = dispatches.submitAutomatic(
    "host",
    "agent",
    client,
    item,
    () =>
      new Promise<void>((_resolve, failure) => {
        reject = failure;
      }),
  );
  dispatches.clearHost("host");
  reject(new Error("old connection failed"));
  await expect(attempt).rejects.toThrow("old connection failed");
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(false);
});

test("a reconnect lifts the automatic-send fence so a transient failure retries once", async () => {
  const dispatches = new QueueDispatchCoordinator();
  const client = {};
  const item = { id: "request" };
  await expect(
    dispatches.submitAutomatic("host", "agent", client, item, async () => {
      throw new Error("connection lost");
    }),
  ).rejects.toThrow("connection lost");
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(true);
  dispatches.clearAutomaticFailures("host");
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(false);
});

test("an attempt that fails after a reconnect cannot fence the new connection", async () => {
  const dispatches = new QueueDispatchCoordinator();
  const client = {};
  const item = {};
  let reject!: (error: Error) => void;
  const attempt = dispatches.submitAutomatic(
    "host",
    "agent",
    client,
    item,
    () =>
      new Promise<void>((_resolve, failure) => {
        reject = failure;
      }),
  );
  dispatches.clearAutomaticFailures("host");
  reject(new Error("old connection failed"));
  await expect(attempt).rejects.toThrow("old connection failed");
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(false);
});

test("automatic retries back off, stop after the bounded attempts, and Retry starts over", async () => {
  const dispatches = new QueueDispatchCoordinator();
  const client = {};
  const item = {};
  const fail = () =>
    dispatches
      .submitAutomatic("host", "agent", client, item, async () => {
        throw new Error("nope");
      })
      .catch(() => undefined);
  const start = Date.now();
  await fail();
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item, start + 1_000)).toBe(true);
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item, start + 10_000)).toBe(false);
  await fail();
  await fail();
  expect(dispatches.automaticFailures("host", "agent", client, item)).toBe(3);
  await fail();
  expect(dispatches.automaticFailures("host", "agent", client, item)).toBe(4);
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item, start + 3_600_000)).toBe(
    true,
  );
  dispatches.forgetAutomaticFailure("host", "agent", client, item);
  expect(dispatches.isAutomaticBlocked("host", "agent", client, item)).toBe(false);
  expect(dispatches.automaticFailures("host", "agent", client, item)).toBe(0);
});
