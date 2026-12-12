import { expect, test } from "vitest";
import { canManagePeople, failureMessage, rolesFor } from "./policy";

test("only owners are offered control over owners", () => {
  expect(rolesFor("owner", "owner")).toEqual(["owner", "admin", "member"]);
  expect(rolesFor("admin", "member")).toEqual(["admin", "member"]);
  expect(rolesFor("admin", "owner")).toEqual([]);
  expect(rolesFor("member", "member")).toEqual([]);
  expect(canManagePeople("member")).toBe(false);
});

test("an unknown failure is shown as unfinished, never as raw text", () => {
  expect(failureMessage(new Error("ORG_SEATS_FULL"))).toBe("Every seat is taken.");
  expect(failureMessage(new Error("toString"))).toBe(failureMessage(new Error("ORG_UNAVAILABLE")));
});
