import { expect, test } from "vitest";
import { REMOTE_CONTEXT_HANDLE_KIND, REMOTE_CONTEXT_HANDLE_KINDS } from "./index.js";

// v0.2.0 (f1f5ef9faf) writes and resumes `amble-remote-context-v1`; records written before the rename
// hold `lyre-remote-context-v1`. Resuming accepts both; only the v0.2.0 spelling is written.
test("the remote context handle kind is written as v0.2.0 writes it and both spellings resume", () => {
  expect(REMOTE_CONTEXT_HANDLE_KIND).toBe("amble-remote-context-v1");
  expect(REMOTE_CONTEXT_HANDLE_KINDS).toEqual([
    "amble-remote-context-v1",
    "lyre-remote-context-v1",
  ]);
});
