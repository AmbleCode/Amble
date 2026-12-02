import { expect, test } from "vitest";
import { allowsFileTransfer, resolveFileTransferDenial, uploadTransferPolicy } from "./policy.js";

test("a local connection is never refused", () => {
  expect(resolveFileTransferDenial(false, () => undefined)).toBeNull();
  expect(allowsFileTransfer(null)).toBe(true);
});

test("a remote owner follows the host Files policy", () => {
  expect(resolveFileTransferDenial(true, () => undefined)).toBeNull();
});

test("an unreadable policy fails closed as unavailable", () => {
  const denial = resolveFileTransferDenial(true, () => {
    throw new Error("config unavailable");
  });
  expect(denial).toBe("unavailable");
  expect(allowsFileTransfer(denial)).toBe(false);
});

test("only an explicit file-transfer upload is bound by the Files policy", () => {
  expect(uploadTransferPolicy("file-transfer", "unavailable")).toEqual([false, "unavailable"]);
  expect(uploadTransferPolicy(undefined, "unavailable")).toEqual([true, null]);
  expect(uploadTransferPolicy("workspace", "disabled")).toEqual([true, null]);
  expect(uploadTransferPolicy("file-transfer", null)).toEqual([true, null]);
});
