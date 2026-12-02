import { describe, expect, test } from "vitest";
import type { AmbleRoutingEntry, AmbleRoutingList } from "@getpaseo/protocol/amble-routing";
import {
  isRoutingSwitchableFailure,
  selectEntry,
  type EntrySelection,
  type SelectEntryInput,
} from "./engine.js";
import { createRoutingPolicy, type RoutingConnection } from "./policy.js";

const STRICT = { oneSubscriptionPerVendor: true, requireSeparateAccountAttestation: true };

const gpt: RoutingConnection = {
  providerId: "codex-key-a",
  sessionOwner: "home:codex-a",
  service: "connections:codex",
  credentialClass: "api-key",
  available: true,
};
const gptLogin: RoutingConnection = {
  providerId: "cli-account-codex",
  sessionOwner: "home:codex-a",
  service: "connections:codex",
  credentialClass: "subscription",
  available: true,
};
const claude: RoutingConnection = {
  providerId: "claude-key",
  sessionOwner: "connection:claude-key",
  service: "connections:claude",
  credentialClass: "api-key",
  available: true,
};
const deepseek: RoutingConnection = {
  providerId: "deepseek-key",
  sessionOwner: "connection:deepseek-key",
  service: "deepseek",
  credentialClass: "api-key",
  available: true,
};
const connectionMap = (...all: RoutingConnection[]) =>
  new Map(all.map((connection) => [connection.providerId, connection]));

function entry(id: string, connection: RoutingConnection, extra?: Partial<AmbleRoutingEntry>) {
  return { id, providerId: connection.providerId, ...extra } satisfies AmbleRoutingEntry;
}

function select(
  list: AmbleRoutingList,
  connections: RoutingConnection[],
  overrides: Partial<SelectEntryInput> = {},
): EntrySelection {
  const policy = createRoutingPolicy(STRICT);
  const map = connectionMap(...connections);
  return selectEntry({
    list,
    connections: map,
    verdicts: policy.evaluateList({ list, connections: map }),
    policy,
    coolingDownUntil: () => null,
    attempted: new Set(),
    usedServices: new Set(connections.map((connection) => connection.service)),
    currentEntryId: null,
    scan: "top",
    limitedEntryIds: new Set(),
    ...overrides,
  });
}

describe("selectEntry", () => {
  const list: AmbleRoutingList = {
    entries: [entry("k1", gpt), entry("k2", gptLogin), entry("k3", claude), entry("k4", deepseek)],
  };
  const all = [gpt, gptLogin, claude, deepseek];

  test("starts at the top of the list in saved order", () => {
    const selected = select(list, all);
    expect(selected.kind === "entry" && selected.entry.id).toBe("k1");
  });

  test("after a failure it takes the next entry and resumes natively inside one service", () => {
    const selected = select(list, all, {
      currentEntryId: "k1",
      attempted: new Set(["k1"]),
      scan: "after-current",
      failure: { reason: "error" },
    });
    expect(selected).toMatchObject({ kind: "entry", mode: "resume" });
    expect(selected.kind === "entry" && selected.entry.id).toBe("k2");
  });

  test("a different service is a Fork", () => {
    const selected = select(list, all, {
      currentEntryId: "k2",
      attempted: new Set(["k1", "k2"]),
      scan: "after-current",
      failure: { reason: "rate" },
    });
    expect(selected).toMatchObject({ kind: "entry", mode: "fork" });
    expect(selected.kind === "entry" && selected.entry.id).toBe("k3");
  });

  test("each entry is tried at most once and the search ends instead of cycling", () => {
    const selected = select(list, all, {
      currentEntryId: "k4",
      attempted: new Set(["k1", "k2", "k3", "k4"]),
      scan: "after-current",
      failure: { reason: "error" },
    });
    expect(selected.kind).toBe("none");
    expect(selected.skipped.filter((skip) => skip.reason === "attempted")).toHaveLength(4);
  });

  test("wraps once to earlier entries that were never tried", () => {
    const selected = select(list, all, {
      currentEntryId: "k3",
      attempted: new Set(["k3"]),
      scan: "after-current",
      failure: { reason: "error" },
    });
    expect(selected.kind === "entry" && selected.entry.id).toBe("k4");
    const wrapped = select(list, all, {
      currentEntryId: "k4",
      attempted: new Set(["k4"]),
      scan: "after-current",
      failure: { reason: "error" },
    });
    expect(wrapped.kind === "entry" && wrapped.entry.id).toBe("k1");
  });

  test("skips disabled, unavailable and cooling-down entries and reports the next reset", () => {
    const disabled: AmbleRoutingList = {
      entries: [
        entry("k1", gpt, { enabled: false }),
        entry("k2", { ...gptLogin, available: false }),
        entry("k3", claude),
        entry("k4", deepseek),
      ],
    };
    const connections = [gpt, { ...gptLogin, available: false }, claude, deepseek];
    const cooling = select(disabled, connections, {
      coolingDownUntil: (id) => ({ "claude-key": 9_000, "deepseek-key": 5_000 })[id] ?? null,
    });
    expect(cooling).toMatchObject({ kind: "none", nextResetAt: 5_000 });
    expect(cooling.skipped.map((skip) => skip.reason)).toEqual([
      "disabled",
      "unavailable",
      "cooling-down",
      "cooling-down",
    ]);
  });

  test("a second subscription of one vendor is manual-only", () => {
    const twoLogins: AmbleRoutingList = {
      entries: [
        entry("k1", gptLogin),
        entry("k2", {
          ...gptLogin,
          providerId: "cli-account-codex-2",
          sessionOwner: "home:codex-b",
        }),
        entry("k3", claude),
      ],
    };
    const connections = [
      gptLogin,
      { ...gptLogin, providerId: "cli-account-codex-2", sessionOwner: "home:codex-b" },
      claude,
    ];
    const selected = select(twoLogins, connections, {
      currentEntryId: "k1",
      attempted: new Set(["k1"]),
      scan: "after-current",
      failure: { reason: "usage" },
    });
    expect(selected.kind === "entry" && selected.entry.id).toBe("k3");
    expect(selected.skipped).toContainEqual(
      expect.objectContaining({ entryId: "k2", reason: "manual-only" }),
    );
  });

  test("same-service keys need the separate-account attestation after a rate limit, not an outage", () => {
    const keys = { ...gpt, providerId: "codex-key-b", sessionOwner: "home:codex-b" };
    const sameVendor: AmbleRoutingList = { entries: [entry("k1", gpt), entry("k2", keys)] };
    const base = {
      currentEntryId: "k1",
      attempted: new Set(["k1"]),
      scan: "after-current" as const,
    };
    const afterRate = select(sameVendor, [gpt, keys], { ...base, failure: { reason: "rate" } });
    expect(afterRate.kind).toBe("none");
    expect(afterRate.skipped[0]).toMatchObject({ entryId: "k2", reason: "policy" });
    const afterOutage = select(sameVendor, [gpt, keys], { ...base, failure: { reason: "error" } });
    expect(afterOutage.kind).toBe("entry");
    const attested: AmbleRoutingList = {
      entries: [entry("k1", gpt), entry("k2", keys, { separateAccount: true })],
    };
    expect(select(attested, [gpt, keys], { ...base, failure: { reason: "rate" } }).kind).toBe(
      "entry",
    );
  });

  test("history is not sent to a service the owner has not allowed for this chat", () => {
    const input = {
      currentEntryId: "k1",
      attempted: new Set(["k1"]),
      scan: "after-current" as const,
    };
    const blocked = select(list, all, {
      ...input,
      usedServices: new Set(["connections:codex"]),
      failure: { reason: "error" },
    });
    // k2 shares the service already holding the history; k3 and k4 do not.
    expect(blocked.kind === "entry" && blocked.entry.id).toBe("k2");
    const onlyForeign = select(
      { entries: [entry("k1", gpt), entry("k3", claude)] },
      [gpt, claude],
      {
        ...input,
        usedServices: new Set(["connections:codex"]),
        failure: { reason: "error" },
      },
    );
    expect(onlyForeign.kind).toBe("none");
    expect(onlyForeign.skipped[0]).toMatchObject({ entryId: "k3", reason: "consent" });
    const allowed = select(
      { entries: [entry("k1", gpt), entry("k3", claude)], allowedServices: ["connections:claude"] },
      [gpt, claude],
      { ...input, usedServices: new Set(["connections:codex"]), failure: { reason: "error" } },
    );
    expect(allowed.kind === "entry" && allowed.entry.id).toBe("k3");
  });

  test("a new request returns to the first usable entry only when asked to scan from the top", () => {
    const cooling = (id: string) => (id === "codex-key-a" ? 7_000 : null);
    const fromTop = select(list, all, {
      currentEntryId: "k3",
      scan: "top",
      coolingDownUntil: cooling,
    });
    expect(fromTop.kind === "entry" && fromTop.entry.id).toBe("k2");
    const afterReset = select(list, all, { currentEntryId: "k3", scan: "top" });
    expect(afterReset).toMatchObject({ kind: "entry", mode: "fork" });
    expect(afterReset.kind === "entry" && afterReset.entry.id).toBe("k1");
  });
});

describe("isRoutingSwitchableFailure", () => {
  test.each([
    "429 rate limit",
    "socket hang up",
    "500 internal server error",
    "model not found",
    "You've hit your session limit",
    "Authentication required.",
  ])("switches on provider error: %s", (message) => {
    expect(isRoutingSwitchableFailure(message)).toBe(true);
  });

  test.each([
    "IMAGE_ATTACHMENT_REVIEW_STALE: review the image again",
    "IMAGE_ATTACHMENT_INVALID: bad image",
    "REMOTE_MODEL_DENIED",
    "PROJECT_ACCESS_DENIED",
    "Permission denied by the host",
    "The turn was canceled by the user",
    "AbortError: aborted",
    "This service is not available in your country",
    "Access denied from your region",
    "Country not supported",
    "REGION_BLOCKED: unsupported territory",
  ])("never switches for errors no other entry could fix: %s", (message) => {
    expect(isRoutingSwitchableFailure(message)).toBe(false);
  });
});
