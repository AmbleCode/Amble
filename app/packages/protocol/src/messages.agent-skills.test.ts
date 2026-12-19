// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  AgentSkillsSaveSelectionRequestSchema,
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages";

describe("agent skills protocol", () => {
  it("parses dotted selection requests and confirmation", () => {
    expect(
      AgentSkillsSaveSelectionRequestSchema.parse({
        type: "agent.skills.save_selection.request",
        requestId: "request-1",
        selection: { mode: "custom", skills: ["paseo"] },
        confirmedRemovals: ["paseo-loop"],
      }),
    ).toMatchObject({ requestId: "request-1" });
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.get_status.request",
        requestId: "request-2",
      }).success,
    ).toBe(true);
  });

  it("parses status responses and keeps the capability optional", () => {
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "agent.skills.get_status.response",
        payload: {
          requestId: "request-3",
          state: "not-installed",
          ops: [{ kind: "add", name: "paseo" }],
          available: ["paseo"],
          installed: [],
          selection: { mode: "all" },
        },
      }).success,
    ).toBe(true);
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "old-daemon",
        features: {},
      }).features.skillManagement,
    ).toBeUndefined();
  });

  it("keeps catalog RPCs additive and bounds host-owned edits", () => {
    const revision = "a".repeat(64);
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "old-daemon",
        features: {},
      }).features.skillCatalog,
    ).toBeUndefined();
    for (const type of ["list", "read", "save", "remove"] as const) {
      expect(
        SessionInboundMessageSchema.safeParse({
          type: `agent.skills.catalog.${type}.request`,
          requestId: "request-4",
          ...(type === "list" ? {} : { id: "codex:custom" }),
          ...(type === "save" ? { content: "# Custom" } : {}),
          ...(type === "save" || type === "remove" ? { expectedRevision: revision } : {}),
        }).success,
      ).toBe(true);
    }
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.catalog.save.request",
        requestId: "request-5",
        id: "codex:custom",
        content: "x".repeat(128 * 1024 + 1),
        expectedRevision: revision,
      }).success,
    ).toBe(false);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "agent.skills.catalog.read.response",
        payload: {
          requestId: "request-4",
          detail: {
            id: "codex:custom",
            name: "custom",
            description: "Custom help",
            source: "user",
            scope: "computer",
            providers: ["Codex"],
            installed: true,
            editable: true,
            removable: true,
            revision,
            content: "# Custom",
            files: [],
          },
        },
      }).success,
    ).toBe(true);
  });

  it("parses skill library list, single install and install-all RPCs", () => {
    const revision = "c".repeat(64);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.catalog.list.request",
        requestId: "library-list",
        includeLibrary: true,
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.catalog.install.request",
        requestId: "library-install",
        id: "library:arxiv",
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.catalog.install_all.request",
        requestId: "library-install-all",
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "agent.skills.catalog.list.response",
        payload: {
          requestId: "library-list",
          items: [
            {
              id: "library:arxiv",
              name: "arxiv",
              description: "Search arXiv",
              source: "lyre",
              scope: "computer",
              providers: ["Supported agents"],
              installed: false,
              editable: false,
              removable: false,
              revision,
              library: {
                group: "built-in",
                category: "research",
                hasScripts: true,
              },
            },
          ],
        },
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "agent.skills.catalog.install_all.response",
        payload: {
          requestId: "library-install-all",
          installed: 177,
          added: 177,
          conflicts: ["pdf"],
        },
      }).success,
    ).toBe(true);
  });

  it("opts into project skills while old catalog requests stay computer-wide", () => {
    const revision = "b".repeat(64);
    const oldRequest = SessionInboundMessageSchema.parse({
      type: "agent.skills.catalog.list.request",
      requestId: "old",
    });
    expect(oldRequest).not.toHaveProperty("includeProjectSkills");
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.catalog.list.request",
        requestId: "new",
        includeProjectSkills: true,
      }).success,
    ).toBe(true);
    expect(
      SessionInboundMessageSchema.safeParse({
        type: "agent.skills.catalog.save.request",
        requestId: "save",
        id: "agents:shared",
        projectId: "registered-project",
        content: "Project instructions",
        expectedRevision: revision,
      }).success,
    ).toBe(true);
    expect(
      SessionOutboundMessageSchema.safeParse({
        type: "agent.skills.catalog.read.response",
        payload: {
          requestId: "read",
          detail: {
            id: "agents:shared",
            name: "shared",
            description: "Project help",
            source: "project",
            scope: "project",
            projectId: "registered-project",
            projectName: "Registered project",
            providers: ["Supported agents"],
            installed: true,
            editable: true,
            removable: true,
            revision,
            content: "Project instructions",
            files: [],
          },
        },
      }).success,
    ).toBe(true);
  });
});
