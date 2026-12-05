import { expect, test } from "vitest";
import { isSavedDeveloperRecord, savedRecordAsViewer } from "./saved-viewer.js";

const developer = {
  principalId: "d",
  permissions: ["workspace.read", "workspace.write", "daemon.read"],
  developer: { principalId: "d", projectIds: ["p"] },
};
const owner = {
  principalId: "o",
  permissions: ["daemon.read", "daemon.manage", "workspace.read", "workspace.write"],
};

test("a saved Developer record is read as a Viewer without its scope", () => {
  const converted = savedRecordAsViewer(developer);
  expect(converted.permissions).toEqual(["daemon.read"]);
  expect("developer" in converted).toBe(false);
});

test("a Developer-preset record without a scope is also read as a Viewer", () => {
  expect(
    savedRecordAsViewer({
      principalId: "d",
      permissions: ["daemon.read", "workspace.write", "workspace.read"],
    }).permissions,
  ).toEqual(["daemon.read"]);
});

test("an Owner record is returned unchanged and never widened", () => {
  expect(isSavedDeveloperRecord(owner)).toBe(false);
  expect(savedRecordAsViewer(owner)).toBe(owner);
});
