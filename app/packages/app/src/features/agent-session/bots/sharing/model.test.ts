import { expect, test } from "vitest";
import { emptyDotsData, readDotsData } from "../model";
import { addSharedBotsCopy } from "./model";

test("a shared definition adds an explicit private copy without copying authority or losing drafts", () => {
  const data = {
    ...emptyDotsData(),
    dots: [{ id: "local", name: "Private", instructions: "private", spaceId: null }],
    selectedDotId: "local",
    tasks: { local: "unsent private task" },
  };
  const result = readDotsData(
    addSharedBotsCopy(
      data,
      {
        id: "shared",
        name: "Researcher",
        instructions: "Draft only.",
        minimumRole: "developer",
        projectId: "approved",
        revision: 2,
        shared: true,
      },
      "copy",
    ),
  );
  expect(result.dots[0]).toEqual(data.dots[0]);
  expect(result.tasks).toEqual(data.tasks);
  expect(result.dots[1]).toEqual({
    id: "copy",
    name: "Researcher",
    instructions: "Draft only.",
    spaceId: null,
    authorizedSpaceIds: [],
    policy: { research: false, memory: false, connectedApps: false, learning: false },
  });
  expect(result.selectedDotId).toBe("copy");
  expect(result.chats).toEqual([]);
});
