import { describe, expect, test } from "vitest";
import {
  ERROR_CATALOGUE_CODES,
  describeErrorCode,
  ERROR_CATALOGUE_FALLBACK_MESSAGE,
} from "./catalogue";

describe("error catalogue", () => {
  test("every catalogued code has a user-safe message and at least one action", () => {
    expect(ERROR_CATALOGUE_CODES.length).toBeGreaterThan(20);
    for (const code of ERROR_CATALOGUE_CODES) {
      const described = describeErrorCode(code);
      expect(described.userMessage.trim().length).toBeGreaterThan(0);
      expect(described.allowedActions.length).toBeGreaterThan(0);
      expect(described.userMessage).not.toMatch(/:\/\//);
      expect(described.userMessage).not.toMatch(/token|password|secret/i);
    }
  });

  test("normalizes a legacy build code to its descriptive successor", () => {
    expect(describeErrorCode("BUILD_FAILED").code).toBe("PROJECT_BUILD_FAILED");
  });

  test("reuses the connection failure taxonomy for transport codes", () => {
    const described = describeErrorCode("OWNER_ACCOUNT_DENIED");
    expect(described.code).toBe("OWNER_ACCOUNT_DENIED");
    expect(described.userMessage).toMatch(/does not own this computer/);
    expect(described.allowedActions).toContain("copy");
  });

  test("gives an unknown bounded code an actionable fallback sentence", () => {
    const described = describeErrorCode("TOTALLY_UNKNOWN_CODE");
    expect(described.userMessage.trim().length).toBeGreaterThan(0);
    expect(described.allowedActions).toContain("copy");
  });

  test("falls back when there is no code at all", () => {
    const described = describeErrorCode("");
    expect(described.code).toBe("UNKNOWN_ERROR");
    expect(described.userMessage).toBe(ERROR_CATALOGUE_FALLBACK_MESSAGE);
  });

  test("marks permission failures as re-grantable and crashes as restartable", () => {
    expect(describeErrorCode("OWNER_ACCESS_REVOKED").allowedActions).toContain("regrant");
    expect(describeErrorCode("RUNTIME_PROJECT_CRASHED").allowedActions).toContain("restart");
    expect(describeErrorCode("RUNTIME_PROJECT_CRASHED").severity).toBe("fatal");
  });
});
