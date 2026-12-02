import { describe, expect, it } from "vitest";
import { takeTestPairLink } from "./test-pair-link";

const LINK = "lyre://pair#offer=abcDEF_-123";
const ISOLATED = {
  AMBLE_HOME: "C:/scratch/home",
  PASEO_HOME: "C:/scratch/home",
  PASEO_ELECTRON_USER_DATA_DIR: "C:/scratch/profile",
};

describe("takeTestPairLink", () => {
  it("returns the link for an isolated build and removes it from the environment", () => {
    const env: NodeJS.ProcessEnv = { ...ISOLATED, AMBLE_TEST_PAIR_LINK: ` ${LINK} ` };
    expect(takeTestPairLink(env)).toBe(LINK);
    expect(env.AMBLE_TEST_PAIR_LINK).toBeUndefined();
  });

  it("ignores the link unless every isolation variable is set", () => {
    for (const missing of Object.keys(ISOLATED)) {
      const env: NodeJS.ProcessEnv = { ...ISOLATED, AMBLE_TEST_PAIR_LINK: LINK };
      delete env[missing];
      expect(takeTestPairLink(env)).toBeNull();
      expect(env.AMBLE_TEST_PAIR_LINK).toBeUndefined();
    }
  });

  it("rejects anything that is not a pairing offer", () => {
    for (const value of ["lyre://preview#invite=abc", "https://example.com", "", "   "]) {
      expect(takeTestPairLink({ ...ISOLATED, AMBLE_TEST_PAIR_LINK: value })).toBeNull();
    }
  });

  it("does nothing when the variable is absent", () => {
    expect(takeTestPairLink({ ...ISOLATED })).toBeNull();
  });
});
