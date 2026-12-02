import { expect, test } from "vitest";
import { emptyDotsData, type Dot } from "../model";
import { botsSlackGrant, botsSlackSpaces } from "./model";
const dot: Dot = {
  id: "dot",
  name: "Researcher",
  instructions: "Precise",
  spaceId: "local",
  authorizedSpaceIds: ["local"],
  policy: { research: true, memory: false, learning: false, connectedApps: true },
};
const data = {
  ...emptyDotsData(),
  policy: dot.policy,
  spaces: [
    {
      id: "local",
      name: "Approved",
      description: "",
      hostBinding: { serverId: "host", spaceId: "host-space" },
    },
    {
      id: "other",
      name: "Foreign",
      description: "",
      hostBinding: { serverId: "host", spaceId: "other-space" },
    },
  ],
};
const draft = {
  model: "claude",
  spaceIds: ["host-space"],
  defaultSpaceId: "host-space",
  pageMode: "read" as const,
  policy: { research: true, memory: false, learning: false, skillDelivery: false },
  connectedApps: true,
};
test("channel review uses only exact host-linked authorized Spaces and submitted capability values", () => {
  expect(botsSlackSpaces(data, dot, "host")).toEqual([{ id: "host-space", label: "Approved" }]);
  expect(botsSlackSpaces(data, dot, "elsewhere")).toEqual([]);
  expect(botsSlackGrant(data, dot, "host", draft)).toEqual(draft);
  expect(() =>
    botsSlackGrant(data, dot, "host", {
      ...draft,
      spaceIds: ["other-space"],
      defaultSpaceId: null,
    }),
  ).toThrow("REVIEW_CHANGED");
  expect(() =>
    botsSlackGrant(data, dot, "host", { ...draft, policy: { ...draft.policy, memory: true } }),
  ).toThrow("REVIEW_CHANGED");
  expect(() => botsSlackGrant(data, { ...dot, authorizedSpaceIds: [] }, "host", draft)).toThrow(
    "REVIEW_CHANGED",
  );
});
