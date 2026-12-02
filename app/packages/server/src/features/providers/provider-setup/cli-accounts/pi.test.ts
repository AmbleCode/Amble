import { expect, test } from "vitest";
import { checkPiCliAccountSetup } from "./pi.js";

test("Pi catalog discovery never supplies native account authentication proof", () => {
  expect(checkPiCliAccountSetup()).toEqual({
    auth: "unknown",
    diagnosticCode: "PI_ACCOUNT_AUTH_UNSUPPORTED",
  });
});
