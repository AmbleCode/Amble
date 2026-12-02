import { describe, expect, it } from "vitest";
import type { AgentMode } from "@getpaseo/protocol/agent-types";
import {
  findModeGroupHeadingId,
  normalizeModeLabelKey,
  partitionAgentModes,
  primaryAgentModeIds,
} from "./mode-groups";

const BUILD: AgentMode = { id: "build", label: "Build" };
const PLAN: AgentMode = { id: "plan", label: "Plan" };
const MAIN_CODING: AgentMode = { id: "main-coding", label: "Main-coding" };
const MAINTAINER: AgentMode = { id: "maintainer", label: "Maintainer" };
const MAINTAINER_DIRECT: AgentMode = { id: "maintainer-direct", label: "Maintainer-direct" };

describe("primaryAgentModeIds", () => {
  it("reports the modes a provider declares", () => {
    expect(primaryAgentModeIds("opencode")).toEqual(["build", "plan"]);
    expect(primaryAgentModeIds("claude")).toContain("plan");
  });

  it("reports nothing for a provider Amble does not declare", () => {
    expect(primaryAgentModeIds("acp-custom")).toEqual([]);
  });
});

describe("normalizeModeLabelKey", () => {
  it("collapses case and punctuation so one label cannot render twice", () => {
    expect(normalizeModeLabelKey("Maintainer-direct")).toBe("maintainerdirect");
    expect(normalizeModeLabelKey("maintainer_direct")).toBe("maintainerdirect");
    expect(normalizeModeLabelKey("Main-Coding")).toBe("maincoding");
  });
});

describe("partitionAgentModes", () => {
  it("separates the provider's own modes from the ones a project added", () => {
    const { primary, project } = partitionAgentModes({
      provider: "opencode",
      modes: [BUILD, PLAN, MAIN_CODING, MAINTAINER, MAINTAINER_DIRECT],
    });

    expect(primary.map((mode) => mode.id)).toEqual(["build", "plan"]);
    expect(project.map((mode) => mode.id)).toEqual([
      "main-coding",
      "maintainer",
      "maintainer-direct",
    ]);
  });

  it("keeps only what the provider reported and never invents a declared mode", () => {
    // A person can delete build from their OpenCode config, so an absent mode
    // must not be resurrected from the manifest.
    const { primary, project } = partitionAgentModes({
      provider: "opencode",
      modes: [MAINTAINER],
    });

    expect(primary).toEqual([]);
    expect(project.map((mode) => mode.id)).toEqual(["maintainer"]);
  });

  it("drops a project mode that repeats a declared mode's id", () => {
    const { primary, project } = partitionAgentModes({
      provider: "opencode",
      modes: [BUILD, PLAN, { id: "plan", label: "Plan" }],
    });

    expect(primary.map((mode) => mode.id)).toEqual(["build", "plan"]);
    expect(project).toEqual([]);
  });

  it("drops a project mode whose label only reads the same as a declared mode", () => {
    const { primary, project } = partitionAgentModes({
      provider: "opencode",
      modes: [BUILD, { id: "Build", label: "Build" }, MAINTAINER],
    });

    expect(primary.map((mode) => mode.id)).toEqual(["build"]);
    expect(project.map((mode) => mode.id)).toEqual(["maintainer"]);
  });

  it("leaves an undeclared provider's modes as one list", () => {
    // ACP and plugin providers report their own modes; there is no declared
    // group for a heading to introduce, so nothing is separated.
    const { primary, project } = partitionAgentModes({
      provider: "acp-custom",
      modes: [BUILD, PLAN],
    });

    expect(primary).toEqual([]);
    expect(project.map((mode) => mode.id)).toEqual(["build", "plan"]);
  });

  it("preserves the reported order within each group", () => {
    const { primary, project } = partitionAgentModes({
      provider: "opencode",
      modes: [MAINTAINER, PLAN, MAIN_CODING, BUILD],
    });

    expect(primary.map((mode) => mode.id)).toEqual(["plan", "build"]);
    expect(project.map((mode) => mode.id)).toEqual(["maintainer", "main-coding"]);
  });
});

describe("findModeGroupHeadingId", () => {
  const OPTIONS = [{ id: "build" }, { id: "plan" }, { id: "main-coding" }, { id: "maintainer" }];

  it("heads the first row of the project group", () => {
    expect(findModeGroupHeadingId(OPTIONS, new Set(["main-coding", "maintainer"]))).toBe(
      "main-coding",
    );
  });

  it("moves to whichever project row a search left standing", () => {
    expect(
      findModeGroupHeadingId([{ id: "maintainer" }], new Set(["main-coding", "maintainer"])),
    ).toBe("maintainer");
  });

  it("shows no heading when a search matched only the provider's own modes", () => {
    expect(findModeGroupHeadingId([{ id: "build" }], new Set(["main-coding"]))).toBeNull();
  });

  it("shows no heading for a provider with no declared group", () => {
    expect(findModeGroupHeadingId(OPTIONS, new Set<string>())).toBeNull();
  });
});
