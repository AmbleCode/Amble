import { beforeEach, expect, test, vi } from "vitest";
import { managePairedOwnerHost } from "./owner-host-manager";

const f = vi.hoisted(() => ({
  desktop: vi.fn(),
  manage: vi.fn(),
  status: vi.fn(),
  token: vi.fn(),
  current: vi.fn(),
  local: vi.fn(),
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: f.desktop }));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountBridge: () => ({ request: f.status }),
  getAccountAccessToken: f.token,
  getAccountSessionGeneration: () => 1,
  isAccountSessionCurrent: f.current,
}));
vi.mock("@/features/remote-routes/remote-access/client/index", () => ({
  manageOwnerHost: f.manage,
}));
beforeEach(() => {
  vi.resetAllMocks();
  f.desktop.mockReturnValue(null);
  f.status.mockResolvedValue({ phase: "connected", userId: "owning-account" });
  f.token.mockResolvedValue("owning-account-bearer");
  f.current.mockReturnValue(true);
  f.manage.mockImplementation(async (_input, authorize) => authorize());
});
const input = { serverId: "host", action: "approve" as const, label: "Phone" };

test("browser/native management passes only the live owning-account authority to the saved-host adapter", async () => {
  const authority = await managePairedOwnerHost(input);
  expect(f.manage).toHaveBeenCalledWith(input, expect.any(Function));
  expect(authority).toMatchObject({ accessToken: "owning-account-bearer" });
  expect(f.current).toHaveBeenCalledWith("owning-account", 1);
});
// ADR-0121: signing in is optional, so these states never present an account bearer; the host
// decides whether an Owner without the owning account may manage.
test.each(["signed-out", "switched", "missing-token"])(
  "%s presents no account bearer to the Owner management adapter",
  async (state) => {
    if (state === "signed-out") f.status.mockResolvedValue({ phase: "signed-out", userId: null });
    if (state === "switched") f.current.mockReturnValue(false);
    if (state === "missing-token") f.token.mockResolvedValue(null);
    const authority = await managePairedOwnerHost(input);
    expect(f.manage).toHaveBeenCalledWith(input, expect.any(Function));
    expect(authority).not.toHaveProperty("accessToken");
  },
);
test("Electron continues supplying authority in Main without requesting a renderer bearer", async () => {
  f.desktop.mockReturnValue({ remoteOwner: { manageHost: f.local } });
  await managePairedOwnerHost(input);
  expect(f.local).toHaveBeenCalledExactlyOnceWith(input);
  expect(f.token).not.toHaveBeenCalled();
  expect(f.manage).not.toHaveBeenCalled();
});
