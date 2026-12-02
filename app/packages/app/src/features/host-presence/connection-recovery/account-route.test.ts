import { beforeEach, expect, test, vi } from "vitest";
import type { HostProfile } from "@/types/host-connection";
import { refreshAccountRoute } from "./account-route";

const fixture = vi.hoisted(() => ({
  native: true,
  current: true,
  resolve: vi.fn(),
  save: vi.fn(async (_offer: unknown, isCurrent: () => boolean) => isCurrent()),
}));
vi.mock("@/constants/platform", () => ({
  get isNative() {
    return fixture.native;
  },
}));
vi.mock("@/features/account-billing/account", () => ({
  isAccountSessionCurrent: () => fixture.current,
  resolveAccountHostRepairOffer: fixture.resolve,
}));
vi.mock("@/features/remote-routes/remote-access", () => ({
  saveOwnerAccountRelayRoute: fixture.save,
}));

const host = { serverId: "host", accountPaired: true } as HostProfile;
const offer = { serverId: "host" };

beforeEach(() => {
  fixture.native = true;
  fixture.current = true;
  fixture.save.mockClear();
  fixture.resolve.mockReset();
  fixture.resolve.mockResolvedValue({ offer, userId: "user", generation: 1 });
});

test("a phone saves the listed address under the account session that read it", async () => {
  expect(await refreshAccountRoute(host)).toBe(true);
  expect(fixture.save).toHaveBeenCalledExactlyOnceWith(offer, expect.any(Function));
  fixture.current = false;
  expect(await refreshAccountRoute(host)).toBe(false);
});

test("without a directory entry nothing is saved", async () => {
  fixture.resolve.mockResolvedValue(null);
  expect(await refreshAccountRoute(host)).toBe(false);
  expect(fixture.save).not.toHaveBeenCalled();
});

test("other platforms never read the account directory", async () => {
  fixture.native = false;
  expect(await refreshAccountRoute(host)).toBe(false);
  expect(fixture.resolve).not.toHaveBeenCalled();
});
