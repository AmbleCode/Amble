import { describe, expect, it } from "vitest";
import { isSavedDeveloperRecord, savedRecordAsViewer } from "./saved-viewer";

const owner = {
  principalId: "o",
  permissions: [
    "daemon.read",
    "daemon.manage",
    "workspace.read",
    "workspace.write",
    "access.manage",
  ],
};
const developer = {
  principalId: "d",
  permissions: ["workspace.read", "workspace.write", "daemon.read"],
};

describe("saved Developer connection conversion", () => {
  it("reads a saved Developer record as a Viewer with narrower permissions", () => {
    const converted = savedRecordAsViewer(developer);
    expect(converted.permissions).toEqual(["daemon.read"]);
    expect(converted.principalId).toBe("d");
    expect(converted.permissions).not.toContain("workspace.write");
  });

  it("drops a Developer scope from a record that still carries one", () => {
    const converted = savedRecordAsViewer({
      ...developer,
      developer: { principalId: "d", projectIds: ["p"] },
    });
    expect("developer" in converted).toBe(false);
    expect(converted.permissions).toEqual(["daemon.read"]);
  });

  it("leaves an Owner record untouched and never widens", () => {
    expect(savedRecordAsViewer(owner)).toBe(owner);
    expect(isSavedDeveloperRecord(owner)).toBe(false);
    for (const p of savedRecordAsViewer(developer).permissions)
      expect(developer.permissions).toContain(p);
  });

  it("is idempotent", () => {
    const once = savedRecordAsViewer(developer);
    expect(savedRecordAsViewer(once)).toBe(once);
  });
});
