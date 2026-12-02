import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createAccountHostBinding } from "../../../../../server/src/features/pairing/account-access/index.js";
import { PairingSnapshot } from "../../../../../server/src/features/pairing/client-identity/index.js";
import { RemoteOwnerAdmission } from "../../../../../server/src/features/remote-routes/remote-access/index.js";
import { createHostAccountBindingSync, type HostBindingAuthorization } from "./host-binding.js";

const accountA = "11111111-1111-4111-8111-111111111111";
const accountB = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";
const credential = "synthetic-account-pairing";
const manualCredential = "synthetic-manual-pairing";

test.each(["shutdown", "sign-out", "account-switch"])(
  "%s preserves or revokes durable account pairings according to user intent",
  async (action) => {
    const home = mkdtempSync(join(tmpdir(), "amble-pairing-shutdown-"));
    let now = Date.parse("2026-10-03T12:00:00Z");
    let snapshot = new PairingSnapshot(home);
    const owner = new RemoteOwnerAdmission(snapshot, "test-host");
    const binding = createAccountHostBinding({
      hostId: "test-host",
      daemonPublicKeyB64: Buffer.alloc(32, 7).toString("base64"),
      store: { bindOwner: () => {} },
      verifyProof: async (context) => ({
        ...context,
        userId: authorization!.userId,
        sessionId,
        expiresAt: new Date(now + 90_000).toISOString(),
      }),
      now: () => now,
      monotonicNow: () => now,
      ownerChange: {
        current: (accountId) => owner.access.revokeEnrolledAccountOwners(accountId),
      },
    });
    const authorizationAbort = new AbortController();
    let authorization: HostBindingAuthorization | null = {
      userId: accountA,
      generation: 1,
      accessToken: "synthetic-account-token",
      expiresAt: now + 3_600_000,
      signal: authorizationAbort.signal,
    };
    const sync = createHostAccountBindingSync({
      authorization: () => authorization,
      issueProof: async () => ({
        proof: "ab".repeat(32),
        expiresAt: new Date(now + 90_000).toISOString(),
      }),
      localRequest: async (route, body) => {
        if (route === "/challenge") return binding.challenge();
        if (route === "/bind") return binding.bind(body);
        if (route === "/clear") return binding.clear(body);
        throw new Error("Unexpected fixture route");
      },
      now: () => now,
    });
    try {
      await sync.sync();
      snapshot.transaction((state) => {
        for (const [id, value, accountId] of [
          ["account-pc", credential, accountA],
          ["manual-pc", manualCredential, undefined],
        ] as const) {
          state.owners.push({
            id,
            label: "Synthetic PC",
            permissions: ["daemon.read"],
            hash: createHash("sha256").update(value).digest("hex"),
            revoked: false,
            ...(accountId ? { accountId } : {}),
          });
        }
      });
      expect(owner.access.authenticate(credential).principalId).toBe("account-pc");

      if (action === "shutdown") {
        await sync.close();
        // AccountController.dispose follows binding cleanup on normal app exit.
        authorizationAbort.abort();
        expect(owner.access.authenticate(credential).principalId).toBe("account-pc");
        now += 90_001;
        expect(binding.status().phase).toBe("unbound");
      } else {
        authorization =
          action === "sign-out"
            ? null
            : {
                ...authorization!,
                userId: accountB,
                generation: 2,
                signal: new AbortController().signal,
              };
        authorizationAbort.abort();
        await sync.sync();
        expect(() => owner.access.authenticate(credential)).toThrow("OWNER_CREDENTIAL_DENIED");
      }
      expect(owner.access.authenticate(manualCredential).principalId).toBe("manual-pc");

      snapshot.close();
      snapshot = new PairingSnapshot(home);
      const restarted = new RemoteOwnerAdmission(snapshot, "test-host");
      if (action === "shutdown")
        expect(restarted.access.authenticate(credential).principalId).toBe("account-pc");
      else
        expect(() => restarted.access.authenticate(credential)).toThrow("OWNER_CREDENTIAL_DENIED");
      expect(restarted.access.authenticate(manualCredential).principalId).toBe("manual-pc");
    } finally {
      await sync.close();
      binding.close();
      snapshot.close();
      for (const name of readdirSync(home)) unlinkSync(join(home, name));
      rmdirSync(home);
    }
  },
);
