import { expect, test, vi } from "vitest";
import {
  invalidateConversationDeclarations,
  readConversationDeclarations,
  retainConversationDeclarations,
} from "./availability";

function client() {
  return {
    listMcpRegistry: vi.fn(async () => ({ servers: [{ name: "tools", transport: "http" }] })),
    listMcpApps: vi.fn(async (_name: string, _signal?: AbortSignal) => [
      { toolName: "totals", resourceUri: "ui://tools/totals" },
    ]),
  };
}

test("mounted rows share one discovery, while explicit opens read current declarations", async () => {
  const host = client();
  const first = retainConversationDeclarations(host, "tools");
  const second = retainConversationDeclarations(host, "tools");
  expect(first.ready).toBe(second.ready);
  await first.ready;
  expect(host.listMcpRegistry).toHaveBeenCalledTimes(1);
  expect(host.listMcpApps).toHaveBeenCalledTimes(1);
  first.release();
  first.release();
  const signal = host.listMcpApps.mock.calls[0]![1]!;
  expect(signal.aborted).toBe(false);
  await readConversationDeclarations(host, "tools", new AbortController().signal);
  expect(host.listMcpApps).toHaveBeenCalledTimes(2);
  second.release();
  expect(signal.aborted).toBe(true);
});

test("invalidation aborts shared discovery and old cleanup cannot remove its replacement", async () => {
  const host = client();
  const old = retainConversationDeclarations(host, "tools");
  await old.ready;
  const signal = host.listMcpApps.mock.calls[0]![1]!;
  invalidateConversationDeclarations(host, "tools");
  expect(signal.aborted).toBe(true);
  const replacement = retainConversationDeclarations(host, "tools");
  old.release();
  const joined = retainConversationDeclarations(host, "tools");
  expect(joined.ready).toBe(replacement.ready);
  await joined.ready;
  expect(host.listMcpApps).toHaveBeenCalledTimes(2);
  replacement.release();
  joined.release();
});

test("clients remain isolated and releasing the last row requires fresh discovery on return", async () => {
  const host = client();
  const other = client();
  const first = retainConversationDeclarations(host, "tools");
  const second = retainConversationDeclarations(other, "tools");
  expect(first.ready).not.toBe(second.ready);
  await Promise.all([first.ready, second.ready]);
  first.release();
  const next = retainConversationDeclarations(host, "tools");
  await next.ready;
  expect(host.listMcpApps).toHaveBeenCalledTimes(2);
  expect(other.listMcpApps).toHaveBeenCalledTimes(1);
  next.release();
  second.release();
});

test("late registry resolution after the last row leaves never starts an MCP read", async () => {
  const host = client();
  let finish = (_value: { servers: { name: string; transport: string }[] }) => {};
  host.listMcpRegistry.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const discovery = retainConversationDeclarations(host, "tools");
  const rejected = expect(discovery.ready).rejects.toMatchObject({ name: "AbortError" });
  discovery.release();
  finish({ servers: [{ name: "tools", transport: "http" }] });
  await rejected;
  expect(host.listMcpApps).not.toHaveBeenCalled();
});
