import { expect, test, vi } from "vitest";
import { createConversationSharesTransport } from "./conversation-shares.js";

const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_fixture",
};
const id = "a".repeat(32);
const secret = "b".repeat(43);
const record = {
  id,
  title: "Reviewed conversation",
  createdAt: "2026-10-16T00:00:00Z",
  expiresAt: "2099-10-16T00:00:00Z",
};
const identity = () => ({
  accessToken: "private-account-fixture",
  signal: new AbortController().signal,
});

test("owner create uses the fixed account endpoint with bounded explicit body and no host fields", async () => {
  const reply = { ...record, url: `https://app.lyrestudio.net/share/${id}#${secret}` };
  const fetcher = vi.fn(async () => Response.json(reply));
  const transport = createConversationSharesTransport(config, fetcher);
  const command = {
    action: "create" as const,
    requestId: "11111111-1111-4111-8111-111111111111",
    bundle: "reviewed",
    expiresIn: 86400 as const,
  };
  expect(await transport.exchange(command, identity())).toEqual(reply);
  expect(fetcher).toHaveBeenCalledWith(
    `${config.projectUrl}/functions/v1/amble-conversation-shares`,
    expect.objectContaining({
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      body: JSON.stringify(command),
    }),
  );
});

test("public resolve sends the capability only as Authorization to its exact separate route", async () => {
  const reply = { bundle: "reviewed", createdAt: record.createdAt, expiresAt: record.expiresAt };
  const fetcher = vi.fn(async () => Response.json(reply));
  expect(
    await createConversationSharesTransport(config, fetcher).resolve({
      id,
      secret,
      signal: new AbortController().signal,
    }),
  ).toEqual(reply);
  expect(fetcher).toHaveBeenCalledWith(
    `${config.projectUrl}/functions/v1/amble-conversation-shares/resolve`,
    expect.objectContaining({
      body: JSON.stringify({ id }),
      headers: expect.objectContaining({ Authorization: `Bearer ${secret}` }),
      referrerPolicy: "no-referrer",
    }),
  );
});

test("signed-out and retired owner requests are rejected before any dispatch", async () => {
  const fetcher = vi.fn();
  const transport = createConversationSharesTransport(config, fetcher);
  const controller = new AbortController();
  controller.abort();
  await expect(
    transport.exchange({ action: "list" }, { accessToken: "private", signal: controller.signal }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(
    transport.exchange({ action: "list" }, { ...identity(), accessToken: "" }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fetcher).not.toHaveBeenCalled();
});

test("a held fetch cannot return after account retirement", async () => {
  const controller = new AbortController();
  const fetcher = vi.fn(() => new Promise<Response>(() => {}));
  const request = createConversationSharesTransport(config, fetcher).exchange(
    { action: "list" },
    { accessToken: "private", signal: controller.signal },
  );
  controller.abort();
  await expect(request).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});

test("invalid endpoints, response URLs, wrong action results and remote error details fail closed", async () => {
  expect(() =>
    createConversationSharesTransport({ ...config, projectUrl: "https://other.invalid" }),
  ).toThrow("SESSION_LINK_SETUP_REQUIRED");
  for (const response of [
    Response.json({ ...record, url: `https://evil.invalid/share/${id}#${secret}` }),
    Response.json({ links: [], extraSecret: "private" }),
    Response.json({ message: "private database error" }, { status: 500 }),
  ]) {
    const transport = createConversationSharesTransport(config, async () => response);
    await expect(transport.exchange({ action: "list" }, identity())).rejects.toThrow(
      "SESSION_LINK_UNAVAILABLE",
    );
  }
});

test("expired public snapshots and oversized bodies are never returned", async () => {
  const transport = createConversationSharesTransport(config, async () =>
    Response.json({
      bundle: "old",
      createdAt: record.createdAt,
      expiresAt: "2020-01-01T00:00:00Z",
    }),
  );
  await expect(
    transport.resolve({ id, secret, signal: new AbortController().signal }),
  ).rejects.toThrow("SESSION_LINK_NOT_FOUND");
  const oversized = createConversationSharesTransport(
    config,
    async () => new Response("x".repeat(4 * 1024 * 1024 + 4097)),
  );
  await expect(oversized.exchange({ action: "list" }, identity())).rejects.toThrow(
    "SESSION_LINK_UNAVAILABLE",
  );
});
