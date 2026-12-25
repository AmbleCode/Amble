import { expect, test, vi } from "vitest";
import { accountReference } from "./account-reference";

const subject = "01234567-89ab-4cde-8f01-23456789abcd";
const expected = "AMBLE1 C033D72A 46A57276 4CF3D768 443C6612 617A6FC5 6FDB9BDB 20A1918C 34A94EA1";

test("account reference matches an independently computed SHA-256 vector without native or DOM APIs", () => {
  vi.stubGlobal("TextEncoder", undefined);
  vi.stubGlobal("window", {});
  try {
    expect(accountReference({ phase: "connected", userId: subject })).toBe(expected);
    expect(accountReference({ phase: "connected", userId: subject.toUpperCase() })).toBe(expected);
    expect(
      accountReference({ phase: "connected", userId: "11234567-89ab-4cde-8f01-23456789abcd" }),
    ).toBe("AMBLE1 586B0139 803FF60D 14D4537E 9AAAF68D 529E0CA0 C2115BE9 8A967781 7FC6EFB2");
    expect(expected).not.toContain(subject);
  } finally {
    vi.unstubAllGlobals();
  }
});

test.each(["signed-out", "signing-in", "unconfigured", "unavailable"] as const)(
  "%s status never retains a reference even with a stale subject",
  (phase) => expect(accountReference({ phase, userId: subject })).toBeNull(),
);

test.each([null, "", "fixture-user", `${subject}extra`, ` ${subject}`, "a".repeat(10000)])(
  "invalid or missing subject fails closed",
  (userId) => expect(accountReference({ phase: "connected", userId })).toBeNull(),
);

test.each([undefined, 123, {}, []])("non-string subjects never produce a reference", (value) => {
  expect(accountReference({ phase: "connected", userId: value as string | null })).toBeNull();
});
