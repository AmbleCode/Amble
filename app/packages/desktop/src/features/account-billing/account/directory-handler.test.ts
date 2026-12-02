import { expect, test, vi } from "vitest";
import { createHostDirectoryHandler } from "./directory-handler.js";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
const value: HostDirectoryStatus = {
  phase: "signed-out",
  userId: null,
  code: "ACCOUNT_AUTH_REQUIRED",
  entries: [],
};
function fixture() {
  const reader = { status: vi.fn(() => value), refresh: vi.fn(async () => value), close: vi.fn() };
  return { reader, handler: createHostDirectoryHandler(reader, (event) => event === "trusted") };
}
test("untrusted frames cannot inspect a directory request or private reader", async () => {
  const f = fixture();
  const input = new Proxy(
    {},
    {
      get() {
        throw new Error("input inspected");
      },
      ownKeys() {
        throw new Error("input inspected");
      },
    },
  );
  await expect(f.handler("guest", input)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(f.reader.status).not.toHaveBeenCalled();
  expect(f.reader.refresh).not.toHaveBeenCalled();
});
test("directory IPC accepts only exact metadata status/refresh actions", async () => {
  const f = fixture();
  for (const input of [
    null,
    [],
    { action: "enroll" },
    { action: "refresh", userId: "forged" },
    { action: "status", accessToken: "secret" },
  ])
    await expect(f.handler("trusted", input)).rejects.toThrow("ACCOUNT_ACCESS_REQUEST_INVALID");
  expect(f.reader.status).not.toHaveBeenCalled();
  expect(f.reader.refresh).not.toHaveBeenCalled();
  expect(await f.handler("trusted", { action: "status" })).toEqual(value);
  expect(f.reader.status).toHaveBeenCalledOnce();
  expect(f.reader.refresh).not.toHaveBeenCalled();
  expect(await f.handler("trusted", { action: "refresh" })).toEqual(value);
  expect(f.reader.refresh).toHaveBeenCalledOnce();
});
