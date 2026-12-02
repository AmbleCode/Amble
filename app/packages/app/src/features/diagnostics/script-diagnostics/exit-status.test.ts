import { describe, expect, it } from "vitest";
import { getScriptExitStatus } from "./exit-status";

describe("script exit status", () => {
  it("recognizes successful completion", () => {
    expect(getScriptExitStatus(0)).toBe("completed");
  });

  it.each([null, undefined, -1073741510, 0xc000013a, 130])(
    "keeps shutdown status %s neutral",
    (code) => expect(getScriptExitStatus(code)).toBe("stopped"),
  );

  it.each([1, 2, 7, 127, 137, 143, -1073741819])(
    "retains a failure without evidence of a user stop: %s",
    (code) => expect(getScriptExitStatus(code)).toBe("failed"),
  );
});
