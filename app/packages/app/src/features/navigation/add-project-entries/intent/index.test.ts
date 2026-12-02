import { describe, expect, it } from "vitest";
import { openAddProjectFlow, type AddProjectHost } from "../../../../add-project-flow/model";

const host: AddProjectHost = {
  serverId: "one",
  label: "Computer",
  online: true,
  canAddProject: true,
  canBrowse: false,
  canCloneGithubRepositories: true,
  canSearchGithubRepositories: false,
  canCreateDirectory: true,
};

describe("Add project intent", () => {
  it("opens on the existing tab without an intent", () => {
    expect(openAddProjectFlow({ hosts: [host] }).tab).toBe("existing");
  });

  it("opens a new app on the new folder tab", () => {
    expect(openAddProjectFlow({ hosts: [host], intent: "new-app" }).tab).toBe("new-folder");
  });

  it("keeps the usual tab on a computer that cannot create a folder", () => {
    const readOnly = { ...host, canCreateDirectory: false };
    expect(openAddProjectFlow({ hosts: [readOnly], intent: "new-app" }).tab).toBe("existing");
  });

  it("keeps the intent while no computer is connected yet", () => {
    expect(openAddProjectFlow({ hosts: [], intent: "new-app" }).tab).toBe("new-folder");
  });
});
