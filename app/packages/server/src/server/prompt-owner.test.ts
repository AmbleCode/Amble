import { expect, test } from "vitest";
import {
  isPromptOwnerSession,
  PROMPT_OWNER_MODE,
  type PromptOwnerSessionState,
} from "./prompt-owner.js";

const paired = (current: ReturnType<NonNullable<PromptOwnerSessionState["revalidatePrincipal"]>>) =>
  ({
    cleanedUp: false,
    hostOwner: true,
    remote: true,
    principalId: "phone",
    revalidatePrincipal: () => current,
  }) satisfies PromptOwnerSessionState;

test("the owner decision defaults to owner-paired", () => {
  expect(PROMPT_OWNER_MODE).toBe("owner-paired");
  expect(isPromptOwnerSession(paired({ permissions: ["daemon.manage"] }))).toBe(true);
  expect(isPromptOwnerSession(paired({ permissions: ["daemon.manage"] }), "local-only")).toBe(
    false,
  );
});

test("a revoked, downgraded or non-owner paired device is refused in the default mode", () => {
  expect(isPromptOwnerSession(paired({ permissions: [] }))).toBe(false);
  expect(isPromptOwnerSession(paired({ permissions: ["daemon.manage"], developer: {} }))).toBe(
    false,
  );
  expect(isPromptOwnerSession(paired(null))).toBe(false);
  expect(
    isPromptOwnerSession({ ...paired({ permissions: ["daemon.manage"] }), hostOwner: false }),
  ).toBe(false);
});
