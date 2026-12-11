import { describe, expect, it } from "vitest";
import { resolveNewChatRoute, type NewChatContext } from "./new-chat-route";

const base: NewChatContext = {
  activeServerId: "studio",
  activeProject: { sourceDirectory: "/work/harbor", projectId: "harbor" },
  preferredServerId: null,
  knownServerIds: ["studio", "build"],
};

describe("resolveNewChatRoute", () => {
  it("starts from the open chat's project when no computer was picked", () => {
    expect(resolveNewChatRoute(base)).toBe(
      resolveNewChatRoute({ ...base, preferredServerId: "studio" }),
    );
    expect(String(resolveNewChatRoute(base))).toContain("serverId=studio");
    expect(String(resolveNewChatRoute(base))).toContain("projectId=harbor");
  });

  it("uses the picked computer and leaves the open chat's project behind", () => {
    const route = String(resolveNewChatRoute({ ...base, preferredServerId: "build" }));
    expect(route).toContain("serverId=build");
    expect(route).not.toContain("projectId");
    expect(route).not.toContain("harbor");
  });

  it("ignores a picked computer that is no longer paired", () => {
    expect(resolveNewChatRoute({ ...base, preferredServerId: "gone" })).toBe(
      resolveNewChatRoute(base),
    );
  });

  it("opens an unscoped New Chat when nothing is open or picked", () => {
    expect(
      String(resolveNewChatRoute({ ...base, activeServerId: null, activeProject: null })),
    ).not.toContain("serverId");
  });
});
