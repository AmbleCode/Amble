import { describe, expect, it } from "vitest";
import type { DiffState } from "@getpaseo/client";
import { checkoutDiffSnapshot, deriveCheckoutDiffResult } from "./diff-snapshot";

const ready = (reviewContext?: { branch: string | null; revision: string }): DiffState => ({
  phase: "ready",
  revision: 3,
  resolved: { baseSha: "a", headSha: "b", mergeBaseSha: "" },
  diffTooLarge: false,
  files: [],
  ...(reviewContext ? { reviewContext } : {}),
});

describe("checkoutDiffSnapshot review identity", () => {
  it("passes the host's reviewContext through to the derived result", () => {
    const context = { branch: null, revision: "e".repeat(64) };
    const snapshot = checkoutDiffSnapshot("/repo", ready(context));
    expect(snapshot.reviewContext).toEqual(context);
    expect(deriveCheckoutDiffResult(snapshot).reviewContext).toEqual(context);
  });

  it("stays absent when the host sent none (older host or unqualified snapshot)", () => {
    const snapshot = checkoutDiffSnapshot("/repo", ready());
    expect("reviewContext" in snapshot).toBe(false);
    expect("reviewContext" in deriveCheckoutDiffResult(snapshot)).toBe(false);
  });
});
