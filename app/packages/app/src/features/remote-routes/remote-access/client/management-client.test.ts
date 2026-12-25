import { expect, test, vi } from "vitest";
import { createOwnerHostManager } from "./management-client";
import type { EnrollmentRecord } from "./enrollment-client";

const offer = {
  serverId: "host",
  daemonPublicKeyB64: "key",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
function fixture() {
  let current = true;
  const record: EnrollmentRecord = {
    principalId: "owner",
    credential: "private-credential",
    label: "Owner",
    permissions: ["access.manage"],
    offer,
  };
  const response: unknown = {
    type: "amble.owner.managed",
    action: "approve",
    invitation: {
      kind: "amble-owner-v1",
      code: "single-use",
      permissions: ["access.manage"],
      offer,
    },
  };
  const deps = { read: vi.fn(async () => record), request: vi.fn(async () => response) };
  const authorize = vi.fn(async () => ({
    accessToken: "owning-account-bearer",
    current: () => current,
  }));
  return {
    deps,
    record,
    authorize,
    retire: () => {
      current = false;
    },
    manage: createOwnerHostManager(deps),
  };
}

test("issues an Owner invitation through the selected saved host with owning-account authority", async () => {
  const f = fixture();
  const result = await f.manage(
    { serverId: "host", action: "approve", label: " Phone " },
    f.authorize,
  );
  expect(f.deps.request).toHaveBeenCalledExactlyOnceWith(f.record, {
    type: "amble.owner.manage",
    action: "approve",
    label: "Phone",
    credential: "private-credential",
    accessToken: "owning-account-bearer",
  });
  expect(result.action).toBe("approve");
  expect(JSON.stringify(result)).not.toContain("private-credential");
  expect(JSON.stringify(result)).not.toContain("owning-account-bearer");
});

test("rejects missing account authority and developer-only access before dispatch", async () => {
  const f = fixture();
  f.authorize.mockRejectedValueOnce(new Error("OWNER_ACCOUNT_DENIED"));
  await expect(
    f.manage({ serverId: "host", action: "approve", label: "Phone" }, f.authorize),
  ).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  f.record.permissions = ["workspace.read"];
  await expect(
    f.manage({ serverId: "host", action: "approve", label: "Phone" }, f.authorize),
  ).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  expect(f.deps.request).not.toHaveBeenCalled();
});

test("account retirement before dispatch stops management", async () => {
  const f = fixture();
  f.retire();
  await expect(
    f.manage({ serverId: "host", action: "approve", label: "Phone" }, f.authorize),
  ).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  expect(f.deps.request).not.toHaveBeenCalled();
});

test.each(["account", "credential"])(
  "%s retirement during dispatch suppresses the late invitation",
  async (kind) => {
    const f = fixture();
    const response = await f.deps.request();
    f.deps.request.mockImplementationOnce(async () => {
      if (kind === "account") f.retire();
      else f.deps.read.mockResolvedValue({ ...f.record, credential: "replacement" });
      return response;
    });
    await expect(
      f.manage({ serverId: "host", action: "approve", label: "Phone" }, f.authorize),
    ).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  },
);

test.each(["serverId", "daemonPublicKeyB64"] as const)(
  "rejects an invitation with another %s",
  async (key) => {
    const f = fixture();
    f.deps.request.mockResolvedValue({
      type: "amble.owner.managed",
      action: "approve",
      invitation: {
        kind: "amble-owner-v1",
        code: "code",
        permissions: ["access.manage"],
        offer: { ...offer, [key]: "other" },
      },
    });
    await expect(
      f.manage({ serverId: "host", action: "approve", label: "Phone" }, f.authorize),
    ).rejects.toThrow("OWNER_ACCOUNT_DENIED");
  },
);

test("an uncertain approval is never automatically retried", async () => {
  const f = fixture();
  f.deps.request.mockRejectedValue(new Error("OWNER_CONNECTION_CLOSED"));
  await expect(
    f.manage({ serverId: "host", action: "approve", label: "Phone" }, f.authorize),
  ).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  expect(f.deps.request).toHaveBeenCalledTimes(1);
});

test("an older host gets only the existing read-only pairing-facts fallback", async () => {
  const f = fixture();
  f.deps.request.mockRejectedValueOnce(new Error("OWNER_CONNECTION_CLOSED")).mockResolvedValueOnce({
    type: "amble.owner.managed",
    action: "list",
    serverId: "host",
    principals: [],
    users: [],
  });
  await f.manage({ serverId: "host", action: "list", includePairingFacts: true }, f.authorize);
  expect(f.deps.request).toHaveBeenLastCalledWith(f.record, {
    type: "amble.owner.manage",
    action: "list",
    credential: f.record.credential,
    accessToken: "owning-account-bearer",
  });
});
