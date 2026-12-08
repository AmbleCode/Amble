import { expect, test } from "vitest";
import { availableWorkspaceTools, parseWorkspaceTool } from "./availability";

test("older and restricted peers expose no new workspace destination", () => {
  expect(availableWorkspaceTools(undefined)).toEqual([]);
  expect(availableWorkspaceTools({ workspaceBoard: false })).toEqual([]);
});
test("only negotiated adapters become reachable and route input cannot select another surface", () => {
  expect(
    availableWorkspaceTools({ workspaceBoard: true, workspaceEnvironments: true }).map(
      (tool) => tool.value,
    ),
  ).toEqual(["board", "environments"]);
  expect(parseWorkspaceTool("../../../settings")).toBeUndefined();
  expect(parseWorkspaceTool(["board"])).toBeUndefined();
  expect(parseWorkspaceTool("board")).toBe("board");
});
