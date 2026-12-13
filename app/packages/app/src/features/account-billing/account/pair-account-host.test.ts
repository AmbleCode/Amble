import { beforeEach, expect, test, vi } from "vitest";
import { pairAccountHostOffer } from "./pair-account-host";
import { notifyAccountSession } from "./session-events";

const account = vi.hoisted(() => ({
  generation: 0,
  token: vi.fn(),
  enroll: vi.fn(),
}));
vi.mock("./runtime", () => ({
  getAccountAccessToken: account.token,
  getAccountSessionGeneration: () => account.generation,
  getAccountBridge: () => undefined,
  isAccountSessionCurrent: () => false,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ enrollAccountHost: account.enroll }),
}));
const offer = {
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

beforeEach(() => {
  account.token.mockReset().mockResolvedValue("account-owned-test-token");
  account.enroll.mockReset().mockResolvedValue(undefined);
});

test.each(["same-generation sign-in", "refresh revocation"])(
  "%s during bearer acquisition cannot dispatch enrollment",
  async () => {
    let resolve!: (token: string) => void;
    account.token.mockImplementationOnce(
      () =>
        new Promise<string>((done) => {
          resolve = done;
        }),
    );
    const operation = pairAccountHostOffer(offer);
    notifyAccountSession("retirement");
    resolve("retired-account-token");
    await expect(operation).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
    expect(account.enroll).not.toHaveBeenCalled();
  },
);

test("epoch change without pairing cleanup denies an acquired bearer", async () => {
  account.token.mockImplementationOnce(async () => {
    account.generation += 1;
    return "retired-account-token";
  });
  await expect(pairAccountHostOffer(offer)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(account.enroll).not.toHaveBeenCalled();
});

test("startup discovery can finish and Electron still delegates an empty renderer bearer", async () => {
  account.token.mockImplementationOnce(async () => {
    notifyAccountSession("initial-discovery");
    return null;
  });
  await pairAccountHostOffer(offer);
  expect(account.enroll).toHaveBeenCalledExactlyOnceWith({
    offer,
    accessToken: "",
    isCurrent: expect.any(Function),
  });
});

test("the outer operation cannot report success after retirement during HostRuntime admission", async () => {
  account.enroll.mockImplementationOnce(async () => {
    notifyAccountSession("retirement");
  });
  await expect(pairAccountHostOffer(offer)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(account.enroll).toHaveBeenCalledOnce();
});

test("the computer's listed name travels with the admission", async () => {
  await pairAccountHostOffer({ ...offer, hostname: "Office PC", platform: "windows" });
  expect(account.enroll).toHaveBeenCalledExactlyOnceWith({
    offer,
    accessToken: "account-owned-test-token",
    isCurrent: expect.any(Function),
    hostname: "Office PC",
    platform: "windows",
  });
});
