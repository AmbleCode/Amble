// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { describe, expect, it } from "vitest";
import { resolveCloseAgentTabPolicy } from "./close-tab-policy";

describe("resolveCloseAgentTabPolicy", () => {
  it("archives root agents when their tab closes", () => {
    expect(resolveCloseAgentTabPolicy({ parentAgentId: null })).toEqual({
      kind: "archive-on-close",
    });
  });

  it("keeps subagent tab close layout-only", () => {
    expect(resolveCloseAgentTabPolicy({ parentAgentId: "parent-agent" })).toEqual({
      kind: "layout-only",
    });
  });

  it("keeps Bot chat tab close layout-only", () => {
    const descriptor = {
      version: 1,
      dotId: "bot",
      name: "Bot",
      instructions: "Help",
      createdAt: 0,
    };
    const labels = { [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) };
    expect(resolveCloseAgentTabPolicy({ parentAgentId: null, labels })).toEqual({
      kind: "layout-only",
    });
  });

  it("preserves the existing archive fallback when the agent is missing", () => {
    expect(resolveCloseAgentTabPolicy(null)).toEqual({ kind: "archive-on-close" });
    expect(resolveCloseAgentTabPolicy(undefined)).toEqual({ kind: "archive-on-close" });
  });
});
