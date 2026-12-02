import { expect, test } from "vitest";
import { assertManagerResumeContext } from "./native-context.js";

const handle = {
  provider: "claude" as const,
  sessionId: "actual-native",
  nativeHandle: "actual-native",
};
test("ordinary legacy records with absent persisted handles retain their existing resume owner", () => {
  expect(() => assertManagerResumeContext({ config: null }, handle)).not.toThrow();
});
test("a strict restored context with missing persisted native identity cannot borrow the supplied handle", () => {
  expect(() =>
    assertManagerResumeContext(
      {
        config: { managerCoordinator: true, managerContextKey: "message-key" },
        managerContext: { key: "message-key", state: "ready", ordinary: null, predecessors: [] },
      },
      handle,
    ),
  ).toThrow("MANAGER_EXECUTION_UNCERTAIN");
});
