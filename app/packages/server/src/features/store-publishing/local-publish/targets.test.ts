import { expect, test } from "vitest";
import {
  localPublishTarget,
  localPublishAppId,
  localPublishReleaseId,
  isLocalPublishTarget,
} from "./targets.js";

test("exact saved release identities stay bounded and malformed reserved identities fail closed", () => {
  const target = localPublishTarget("workspace", "app", "saved-release");
  expect(localPublishAppId(target)).toBe("app");
  expect(localPublishReleaseId(target)).toBe("saved-release");
  expect(localPublishReleaseId(localPublishTarget("workspace", "app"))).toBeNull();
  for (const scriptName of [
    "amble-local-publish:",
    "amble-local-publish:app@",
    "amble-local-publish:app@../other",
    "amble-local-publish:app@a@b",
    `amble-local-publish:app@${"a".repeat(200)}`,
  ]) {
    const invalid = { workspaceId: "workspace", scriptName };
    expect(isLocalPublishTarget(invalid)).toBe(true);
    expect(localPublishAppId(invalid)).toBeNull();
    expect(localPublishReleaseId(invalid)).toBeNull();
  }
});
