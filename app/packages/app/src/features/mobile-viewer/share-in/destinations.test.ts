import { describe, expect, it } from "vitest";
import { listShareDestinations } from "./destinations";

describe("listShareDestinations", () => {
  it("lists one destination per computer a project lives on", () => {
    const result = listShareDestinations([
      {
        projectName: "App",
        hosts: [
          { serverId: "a", projectId: "p1", iconWorkingDir: "/x" },
          { serverId: "b", projectId: "p2", iconWorkingDir: "/y" },
        ],
      },
      { projectName: "Empty", hosts: [] },
    ] as never);
    expect(result.map((d) => d.key)).toEqual(["a:p1", "b:p2"]);
    expect(result[1]).toMatchObject({ label: "App", serverId: "b", sourceDirectory: "/y" });
  });
});
