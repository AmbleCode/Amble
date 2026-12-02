import { expect, test } from "vitest";
import { ClientAdmission } from "./admission.js";
import type { PairingState, Principal, Device } from "./schema.js";

const PUBLIC_KEY = "A".repeat(43) + "=";
const OTHER_KEY = "B".repeat(43) + "=";
const TARGET = { workspaceId: "workspace", scriptName: "dev" };
const REFUSED = "TIER_CLIENT_LIMIT";

function owner(id: string, revoked = false): Principal {
  return {
    id,
    label: id,
    hash: "a".repeat(64),
    permissions: ["workspace.read", "workspace.write"],
    revoked,
  };
}
function device(id: string, revoked = false): Device {
  return {
    id,
    label: id,
    hash: "b".repeat(64),
    target: TARGET,
    revoked,
    launchPolicy: "start-or-attach",
  };
}
function state(overrides: Partial<PairingState> = {}): PairingState {
  return { version: 1, generation: 0, owners: [], previews: [], links: [], ...overrides };
}
function admission(current: PairingState, limit: number) {
  return new ClientAdmission(
    () => current,
    () => limit,
    () => new Error(REFUSED),
  );
}

test("two grants linked to one installation share a single slot", () => {
  const current = state({
    owners: [owner("o")],
    previews: [device("p")],
    links: [
      { family: "owner", grantId: "o", publicKey: PUBLIC_KEY },
      { family: "preview", grantId: "p", publicKey: PUBLIC_KEY },
    ],
  });
  const pool = admission(current, 3);
  const releaseOwner = pool.reserve("owner", "o");
  const releasePreview = pool.reserve("preview", "p");
  expect(pool.active).toBe(1);
  releaseOwner();
  expect(pool.active).toBe(1);
  releasePreview();
  expect(pool.active).toBe(0);
});

test("an unlinked legacy grant is counted separately from its family sibling", () => {
  const current = state({ owners: [owner("legacy")], previews: [device("legacy")] });
  const pool = admission(current, 3);
  pool.reserve("owner", "legacy");
  pool.reserve("preview", "legacy");
  expect(pool.active).toBe(2);
});

test("the limit denies a new installation and frees on release", () => {
  const current = state({
    previews: [device("a"), device("b"), device("c"), device("d")],
    links: [
      { family: "preview", grantId: "a", publicKey: PUBLIC_KEY },
      { family: "preview", grantId: "b", publicKey: OTHER_KEY },
      { family: "preview", grantId: "c", publicKey: "C".repeat(43) + "=" },
      { family: "preview", grantId: "d", publicKey: "D".repeat(43) + "=" },
    ],
  });
  const pool = admission(current, 3);
  const releaseA = pool.reserve("preview", "a");
  pool.reserve("preview", "b");
  pool.reserve("preview", "c");
  expect(pool.active).toBe(3);
  expect(() => pool.reserve("preview", "d")).toThrow(REFUSED);
  releaseA();
  expect(() => pool.reserve("preview", "d")).not.toThrow();
  expect(pool.active).toBe(3);
});

test("release is idempotent and never frees another identity", () => {
  const current = state({
    previews: [device("a"), device("b")],
    links: [
      { family: "preview", grantId: "a", publicKey: PUBLIC_KEY },
      { family: "preview", grantId: "b", publicKey: OTHER_KEY },
    ],
  });
  const pool = admission(current, 3);
  const releaseA = pool.reserve("preview", "a");
  pool.reserve("preview", "b");
  releaseA();
  releaseA();
  expect(pool.active).toBe(1);
});

test("a downgrade keeps admitted identities, accepts their extra sessions and denies a new one", () => {
  const current = state({
    previews: [device("a"), device("b"), device("c"), device("d")],
    links: [
      { family: "preview", grantId: "a", publicKey: PUBLIC_KEY },
      { family: "preview", grantId: "b", publicKey: OTHER_KEY },
      { family: "preview", grantId: "c", publicKey: "C".repeat(43) + "=" },
      { family: "preview", grantId: "d", publicKey: "D".repeat(43) + "=" },
    ],
  });
  let limit = 3;
  const pool = new ClientAdmission(
    () => current,
    () => limit,
    () => new Error(REFUSED),
  );
  const releaseA = pool.reserve("preview", "a");
  pool.reserve("preview", "b");
  pool.reserve("preview", "c");
  limit = 1;
  // An already-admitted installation may add another session at the lower cap...
  const secondSession = pool.reserve("preview", "a");
  // ...but a brand-new installation is denied, and no admitted one is evicted.
  expect(() => pool.reserve("preview", "d")).toThrow(REFUSED);
  expect(pool.active).toBe(3);
  releaseA();
  secondSession();
  expect(pool.active).toBe(2);
});

test("a revoked grant is denied and a zero limit admits nothing", () => {
  const current = state({
    previews: [device("live"), device("gone", true)],
    links: [{ family: "preview", grantId: "live", publicKey: PUBLIC_KEY }],
  });
  const pool = admission(current, 3);
  expect(() => pool.reserve("preview", "gone")).toThrow("PAIRING_IDENTITY_DENIED");
  const none = admission(current, 0);
  expect(() => none.reserve("preview", "live")).toThrow(REFUSED);
  expect(none.active).toBe(0);
});
