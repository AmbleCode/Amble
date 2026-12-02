import { describe, expect, it } from "vitest";
import { coordinatorHandoffScope } from "./coordinator-scope.js";

const document = {
  projects: [
    { id: "p1", name: "Growth", spaceId: null, dotIds: ["seo", "videos"] },
    { id: "p2", name: "Job hunt", spaceId: null, dotIds: ["job"] },
  ],
};

describe("coordinatorHandoffScope", () => {
  it("limits a Coordinator to its own project's members", () => {
    expect([...(coordinatorHandoffScope(document, "coordinator-p1") ?? [])]).toEqual([
      "seo",
      "videos",
    ]);
    expect([...(coordinatorHandoffScope(document, "coordinator-p2") ?? [])]).toEqual(["job"]);
  });

  it("leaves an ordinary bot unrestricted", () => {
    expect(coordinatorHandoffScope(document, "seo")).toBeNull();
  });

  it("fails closed for a Coordinator whose project is gone", () => {
    expect(coordinatorHandoffScope(document, "coordinator-missing")?.size).toBe(0);
  });
});
