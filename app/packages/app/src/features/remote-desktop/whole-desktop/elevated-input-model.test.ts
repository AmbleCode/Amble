import { describe, expect, test } from "vitest";
import {
  elevatedLevelOptions,
  pendingFromResult,
  reconcilePending,
  type ElevatedInputDevice,
} from "./elevated-input-model";

describe("elevated input model", () => {
  test("marks each level lower, higher or current", () => {
    expect(elevatedLevelOptions("security-prompts")).toEqual([
      { level: "standard", change: "lower" },
      { level: "security-prompts", change: "none" },
      { level: "administrator-windows", change: "approve-at-computer" },
      { level: "administrator-approval", change: "approve-at-computer" },
    ]);
  });

  test("a raise shows its code and a lower or failure shows nothing", () => {
    expect(
      pendingFromResult("d", "security-prompts", {
        status: "approve",
        code: "ABCD-1234-WXYZ-5678-9ABC-DEFG",
      }),
    ).toEqual({ deviceId: "d", level: "security-prompts", code: "ABCD-1234-WXYZ-5678-9ABC-DEFG" });
    expect(pendingFromResult("d", "standard", { status: "done" })).toBeNull();
    expect(pendingFromResult("d", "standard", { status: "failed" })).toBeNull();
  });

  test("a code that is not a real enrollment code is never shown", () => {
    for (const code of [
      "",
      "abcd-1234-wxyz",
      "ABCD-1234",
      "ABCD-1234-WXYZ-5678-9ABC-DEFG-0000",
      "ILOU-1111-1111",
    ])
      expect(pendingFromResult("d", "security-prompts", { status: "approve", code })).toBeNull();
  });

  test("pending stays until the service reports the requested level", () => {
    const pending = {
      deviceId: "d",
      level: "security-prompts" as const,
      code: "ABCD-1234-WXYZ-5678-9ABC-DEFG",
    };
    const device = (level: ElevatedInputDevice["level"]): ElevatedInputDevice => ({
      id: "d",
      name: "Phone",
      level,
    });
    expect(reconcilePending(pending, [device("standard")])).toEqual(pending);
    expect(reconcilePending(pending, [device("security-prompts")])).toBeNull();
    expect(reconcilePending(pending, [])).toBeNull();
    expect(reconcilePending(null, [device("standard")])).toBeNull();
  });
});
