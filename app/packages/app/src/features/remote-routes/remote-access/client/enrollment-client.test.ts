import { expect, test, vi } from "vitest";
import { createOwnerEnrollmentClient, type EnrollmentRecord } from "./enrollment-client";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import {
  clearAccountPairings,
  getAccountPairingGeneration,
} from "@/features/account-billing/account/pairing-lifecycle";
import { notifyAccountSession } from "@/features/account-billing/account/session-events";

const offer = {
  serverId: "host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const relayOffer: RemoteOffer = { ...offer };
const TOKEN = "account-token-abcdefghijklmnopqrstuvwxyz";

function fixture(
  request: (
    offer: OwnerConnectionOffer,
    input: unknown,
    maxResponseChars?: number,
  ) => Promise<unknown>,
  afterSave?: (saved: EnrollmentRecord[]) => Promise<void>,
) {
  const saved: EnrollmentRecord[] = [];
  const closed: string[] = [];
  const capacity = vi.fn(async () => {});
  const save = vi.fn(async (record: EnrollmentRecord) => {
    saved.push(record);
    await afterSave?.(saved);
  });
  const forget = vi.fn(async (_serverId: string, expected: EnrollmentRecord) => {
    const index = saved.findIndex(
      (record) =>
        record.credential === expected.credential &&
        record.principalId === expected.principalId &&
        record.accountPaired === expected.accountPaired &&
        JSON.stringify(record.offer) === JSON.stringify(expected.offer),
    );
    if (index < 0) return false;
    saved.splice(index, 1);
    return true;
  });
  return {
    saved,
    closed,
    capacity,
    save,
    forget,
    client: createOwnerEnrollmentClient({
      request,
      checkCapacity: capacity,
      save,
      forget,
      closePreviews: vi.fn(async (serverId: string) => {
        closed.push(serverId);
      }),
      deviceModel: () => "Reviewer phone",
    }),
  };
}

test("a brand-new device signed into the owner account enrolls with no prior pairing", async () => {
  const request = vi.fn(async (_offer: unknown, input: unknown) => {
    expect(input).toMatchObject({ type: "lyre.owner.account", accessToken: TOKEN });
    return {
      principalId: "principal-1",
      label: "Reviewer phone",
      credential: "credential-1",
      permissions: ["workspace.read", "workspace.write"],
      relayOffer,
    };
  });
  const f = fixture(request);
  const result = await f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
  expect(result).toEqual({
    serverId: "host",
    label: "Reviewer phone",
    offer,
    relayOffer,
    discard: expect.any(Function),
  });
  expect(f.saved).toEqual([
    {
      accountPaired: true,
      principalId: "principal-1",
      label: "Reviewer phone",
      credential: "credential-1",
      permissions: ["workspace.read", "workspace.write"],
      offer,
      relayOffer,
    },
  ]);
  expect(f.closed).toEqual(["host", "host"]);
});

test("logout discards late account admission and permits fresh admission after login", async () => {
  let resolve!: (value: unknown) => void;
  const result = {
    principalId: "principal",
    label: "Phone",
    credential: "credential",
    permissions: ["daemon.read"],
  };
  const request = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValue(result);
  const f = fixture(request);
  const pending = f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  await clearAccountPairings();
  resolve(result);
  await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(f.saved).toEqual([]);
  expect(request).toHaveBeenLastCalledWith(offer, {
    type: "lyre.owner.revoke",
    credential: "credential",
  });
  await f.client.enrollWithAccount!({ offer, accessToken: "new-account-token" });
  expect(f.saved).toEqual([expect.objectContaining({ accountPaired: true })]);
});

test("a wrong or unentitled account denial keeps its exact code and stores nothing", async () => {
  const request = vi.fn(async () => {
    throw new Error("OWNER_ACCOUNT_DENIED");
  });
  const f = fixture(request);
  await expect(f.client.enrollWithAccount!({ offer, accessToken: TOKEN })).rejects.toThrow(
    "OWNER_ACCOUNT_DENIED",
  );
  expect(f.saved).toHaveLength(0);
});

test("a second concurrent account enrollment is refused before it can double-pair", async () => {
  let release!: (value: unknown) => void;
  const request = vi.fn(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const f = fixture(request);
  const first = f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
  await expect(f.client.enrollWithAccount!({ offer, accessToken: TOKEN })).rejects.toThrow(
    "OWNER_ENROLLMENT_BUSY",
  );
  release({
    principalId: "principal-1",
    label: "Reviewer phone",
    credential: "credential-1",
    permissions: ["workspace.read", "workspace.write"],
  });
  await first;
  expect(request).toHaveBeenCalledOnce();
});

const admission = {
  principalId: "issued-principal",
  label: "Phone",
  credential: "issued-credential",
  permissions: ["daemon.read"],
};

test("a retired originating scope cannot acquire a fresh lifetime at enrollment", async () => {
  const request = vi.fn().mockResolvedValue(admission);
  const f = fixture(request);
  await expect(
    f.client.enrollWithAccount!({
      offer,
      accessToken: TOKEN,
      isCurrent: () => false,
    }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(f.capacity).not.toHaveBeenCalled();
  expect(f.closed).toEqual([]);
  expect(request).not.toHaveBeenCalled();
  expect(f.save).not.toHaveBeenCalled();
});

test("retirement during capacity checking cannot begin preview closure or enrollment", async () => {
  const request = vi.fn().mockResolvedValue(admission);
  const f = fixture(request);
  let release!: () => void;
  f.capacity.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const pending = f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
  await vi.waitFor(() => expect(f.capacity).toHaveBeenCalledOnce());
  notifyAccountSession("retirement");
  release();
  await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(f.closed).toEqual([]);
  expect(request).not.toHaveBeenCalled();
  expect(f.save).not.toHaveBeenCalled();
  expect(f.forget).not.toHaveBeenCalled();
});

test.each(["sign-in retirement", "refresh revocation"])(
  "%s with unchanged pairing generation rejects and revokes a late response",
  async () => {
    let resolve!: (value: unknown) => void;
    const request = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValue({});
    const f = fixture(request);
    const pairing = getAccountPairingGeneration();
    const pending = f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    notifyAccountSession("retirement");
    resolve(admission);
    await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
    expect(getAccountPairingGeneration()).toBe(pairing);
    expect(f.save).not.toHaveBeenCalled();
    expect(f.forget).not.toHaveBeenCalled();
    expect(request).toHaveBeenLastCalledWith(offer, {
      type: "lyre.owner.revoke",
      credential: admission.credential,
    });
  },
);

test("retirement during durable save removes only the saved issued record", async () => {
  const request = vi.fn().mockResolvedValue(admission);
  const f = fixture(request, async () => {
    notifyAccountSession("retirement");
  });
  await expect(f.client.enrollWithAccount!({ offer, accessToken: TOKEN })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  expect(f.saved).toEqual([]);
  expect(f.forget).toHaveBeenCalledExactlyOnceWith(
    "host",
    expect.objectContaining({
      credential: admission.credential,
      principalId: admission.principalId,
      offer,
    }),
  );
});

test("a replacement record survives old admission cleanup after a save reports failure", async () => {
  const request = vi.fn().mockResolvedValue(admission);
  const f = fixture(request, async (saved) => {
    saved.splice(0, 1, {
      ...saved[0]!,
      principalId: "replacement-principal",
      credential: "replacement-credential",
      accountPaired: false,
    });
    throw new Error("OWNER_STORAGE_UNAVAILABLE");
  });
  await expect(f.client.enrollWithAccount!({ offer, accessToken: TOKEN })).rejects.toThrow(
    "OWNER_STORAGE_UNAVAILABLE",
  );
  expect(f.saved).toEqual([
    expect.objectContaining({
      credential: "replacement-credential",
      accountPaired: false,
    }),
  ]);
  expect(request).toHaveBeenLastCalledWith(offer, {
    type: "lyre.owner.revoke",
    credential: admission.credential,
  });
});

test("returned cleanup is idempotent and preserves a later same-host enrollment", async () => {
  const request = vi.fn().mockResolvedValue(admission);
  const f = fixture(request);
  const result = await f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
  f.saved[0] = {
    ...f.saved[0]!,
    principalId: "replacement-principal",
    credential: "replacement-credential",
  };
  await result.discard!();
  await result.discard!();
  expect(f.saved[0]?.credential).toBe("replacement-credential");
  expect(f.forget).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(offer, {
    type: "lyre.owner.revoke",
    credential: admission.credential,
  });
});

test.each([{ serverId: "different-host" }, { daemonPublicKeyB64: "B".repeat(43) + "=" }])(
  "relay pin substitution %j is denied before save even when revoke fails",
  async (substitution) => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        ...admission,
        relayOffer: { ...offer, ...substitution },
      })
      .mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
    const f = fixture(request);
    await expect(f.client.enrollWithAccount!({ offer, accessToken: TOKEN })).rejects.toThrow(
      "OWNER_ENROLLMENT_HOST_MISMATCH",
    );
    expect(f.saved).toEqual([]);
    expect(f.save).not.toHaveBeenCalled();
    expect(f.forget).not.toHaveBeenCalled();
    expect(request).toHaveBeenLastCalledWith(offer, {
      type: "lyre.owner.revoke",
      credential: admission.credential,
    });
  },
);

test.each([null, undefined])(
  "valid admission without relay metadata (%s) still succeeds",
  async (value) => {
    const request = vi.fn().mockResolvedValue({ ...admission, relayOffer: value });
    const f = fixture(request);
    const result = await f.client.enrollWithAccount!({ offer, accessToken: TOKEN });
    expect(result.relayOffer).toBeNull();
    expect(f.saved).toHaveLength(1);
    expect(f.saved[0]).not.toHaveProperty("relayOffer");
    expect(f.forget).not.toHaveBeenCalled();
  },
);

test("a v0.2.9 computer's reply naming desktop.control, left out of its code, enrolls", async () => {
  const code = ["daemon.read", "desktop.use", "permissions.manage"] as const;
  const f = fixture(async () => ({
    principalId: "principal-1",
    label: "Phone",
    credential: "credential-1",
    permissions: [...code, "desktop.control"],
  }));
  await f.client.enroll({
    kind: "amble-owner-v1",
    code: "123456",
    offer,
    permissions: [...code],
  });
  expect(f.saved).toHaveLength(1);
});
