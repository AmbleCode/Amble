import { expect, test } from "vitest";
import { REMOTE_CONTEXT_HANDLE_KIND, REMOTE_CONTEXT_HANDLE_KINDS } from "./index.js";

test("the remote context handle kind is written and resumed as amble-remote-context-v1", () => {
  expect(REMOTE_CONTEXT_HANDLE_KIND).toBe("amble-remote-context-v1");
  expect(REMOTE_CONTEXT_HANDLE_KINDS).toEqual(["amble-remote-context-v1"]);
});
