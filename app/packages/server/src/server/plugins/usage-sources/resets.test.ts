import { expect, it, vi } from "vitest";
import { UsageSourceRegistry } from "./index.js";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
function fixture() {
  const registry = new UsageSourceRegistry();
  const input = { codexHome: "/known/host/path" };
  const identify = vi.fn(async () => ({ key: "account-a" }));
  const read = vi.fn(async () => ({
    status: "ready" as const,
    availableCount: 2,
    expiresAt: null,
  }));
  const consume = vi.fn(
    async (_input: unknown, _account: string, _key: string, authorized: () => boolean) => {
      if (!authorized()) throw new Error("denied");
      return "reset" as const;
    },
  );
  const fetch = vi.fn(async () => ({ status: "available", windows: [] }));
  registry.register({
    id: "codex",
    label: "Codex",
    discover: async () => [input],
    identify,
    fetch,
    resets: { read, consume },
  });
  return { registry, input, identify, read, consume, fetch };
}

it("only consumes a known re-identified report using host-owned input", async () => {
  const f = fixture();
  await f.registry.listReports();
  await expect(f.registry.consumeReset("codex:forged", "key", () => true)).rejects.toMatchObject({
    code: "usage_reset_unavailable",
  });
  await f.registry.consumeReset("codex:account-a", "key", () => true);
  expect(f.consume).toHaveBeenCalledWith(f.input, "account-a", "key", expect.any(Function));
});
it("denies read-only authority before identity/provider calls", async () => {
  const f = fixture();
  await f.registry.listReports();
  f.identify.mockClear();
  await expect(
    f.registry.consumeReset("codex:account-a", "key", () => false),
  ).rejects.toMatchObject({ code: "permission_denied" });
  expect(f.identify).not.toHaveBeenCalled();
  expect(f.consume).not.toHaveBeenCalled();
});
it("denies changed account without consuming a different default account", async () => {
  const f = fixture();
  await f.registry.listReports();
  f.identify.mockResolvedValue({ key: "account-b" });
  await expect(f.registry.consumeReset("codex:account-a", "key", () => true)).rejects.toMatchObject(
    { reason: "account_changed" },
  );
  expect(f.consume).not.toHaveBeenCalled();
});
it("same-account rediscovery does not invalidate an in-progress redemption", async () => {
  const f = fixture();
  await f.registry.listReports();
  f.consume.mockImplementationOnce(async (_input, _account, _key, authorized) => {
    await f.registry.listReports();
    expect(authorized()).toBe(true);
    return "reset";
  });
  expect(await f.registry.consumeReset("codex:account-a", "key", () => true)).toBe("reset");
});
it("source removal revokes an in-progress redemption", async () => {
  const f = fixture();
  await f.registry.listReports();
  f.consume.mockImplementationOnce(async (_input, _account, _key, authorized) => {
    f.registry.unregister("codex");
    expect(authorized()).toBe(false);
    throw new Error("denied");
  });
  await expect(f.registry.consumeReset("codex:account-a", "key", () => true)).rejects.toThrow(
    "denied",
  );
});
it("deduplicates availability and drains pre-reset quota/availability before refreshing", async () => {
  const f = fixture();
  await f.registry.listReports();
  const oldQuota = deferred<{ status: string; windows: [] }>();
  const oldAvailability = deferred<{ status: "ready"; availableCount: number; expiresAt: null }>();
  f.fetch.mockReturnValueOnce(oldQuota.promise);
  f.read.mockReturnValueOnce(oldAvailability.promise);
  const quota = f.registry.listReports({ reportIds: ["codex:account-a"], forceRefresh: true });
  const availability = f.registry.readReset("codex:account-a");
  expect(f.registry.readReset("codex:account-a")).toBe(availability);
  let completed = false;
  const consumed = f.registry
    .consumeReset("codex:account-a", "key", () => true)
    .then(() => {
      completed = true;
      return void 0;
    });
  await vi.waitFor(() => expect(f.consume).toHaveBeenCalledOnce());
  expect(completed).toBe(false);
  oldQuota.resolve({ status: "available", windows: [] });
  oldAvailability.resolve({ status: "ready", availableCount: 2, expiresAt: null });
  await Promise.all([quota, availability, consumed]);
  f.read.mockResolvedValue({ status: "ready", availableCount: 1, expiresAt: null });
  await f.registry.listReports({ reportIds: ["codex:account-a"] });
  expect(await f.registry.readReset("codex:account-a")).toMatchObject({ availableCount: 1 });
  expect(f.fetch).toHaveBeenCalledTimes(3);
});
