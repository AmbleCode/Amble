// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  CLIENT_SLASH_COMMANDS,
  availableClientSlashCommands,
  buildDraftAgentSetup,
  resolveClientSlashCommand,
  resolveOrchestrationTaskSeed,
} from "@/client-slash-commands";
import type { Agent } from "@/stores/session-store";

function createAgent(overrides: Partial<Agent> = {}): Agent {
  const now = new Date("2026-05-15T00:00:00.000Z");
  return {
    serverId: "server-1",
    id: "agent-1",
    provider: "codex",
    status: "idle",
    createdAt: now,
    updatedAt: now,
    lastUserMessageAt: now,
    lastActivityAt: now,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: true,
    },
    currentModeId: "mode-current",
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    runtimeInfo: {
      provider: "codex",
      sessionId: "session-1",
      model: "runtime-model",
      modeId: "runtime-mode",
      thinkingOptionId: "runtime-thinking",
    },
    title: "Agent",
    cwd: "/repo",
    model: "agent-model",
    thinkingOptionId: "think-hard",
    options: { "web-search": true, effort: "high" },
    parentAgentId: null,
    labels: {},
    ...overrides,
    turn: overrides.turn ?? { phase: "idle", cancellationRequestId: null },
  };
}

describe("/pet", () => {
  it("resolves on web and desktop, even with attachments in the draft", () => {
    expect(resolveClientSlashCommand({ text: "/pet", hasAttachments: false })).toMatchObject({
      name: "pet",
      kind: "toggle-pet",
      execution: "immediate",
    });
    expect(resolveClientSlashCommand({ text: "/pet", hasAttachments: true })?.kind).toBe(
      "toggle-pet",
    );
  });
  it("is offered only where the floating pet can be drawn", () => {
    expect(availableClientSlashCommands(true).map((command) => command.name)).toContain("pet");
    expect(availableClientSlashCommands(false).map((command) => command.name)).not.toContain("pet");
    expect(availableClientSlashCommands(false).map((command) => command.name)).toContain("exit");
  });
});

describe("resolveClientSlashCommand", () => {
  it("declares the exact canonical client commands with their aliases", () => {
    expect(
      CLIENT_SLASH_COMMANDS.map((command) => [
        command.name,
        [...command.aliases],
        command.execution,
      ]),
    ).toEqual([
      ["exit", ["quit", "q"], "immediate"],
      ["clear", ["new"], "immediate"],
      ["orchestration", ["orchestrate"], "immediate"],
      ["btw", [], "insert"],
      ["later", [], "insert"],
      ["skills", [], "immediate"],
      ["delegate", [], "immediate"],
      ["pet", [], "immediate"],
      ["hatch", [], "insert"],
    ]);
  });
  it("resolves canonical names and aliases after trimming", () => {
    expect(resolveClientSlashCommand({ text: " /quit ", hasAttachments: false })).toMatchObject({
      name: "exit",
      kind: "archive-agent",
      execution: "immediate",
    });
    expect(resolveClientSlashCommand({ text: "/exit", hasAttachments: false })).toMatchObject({
      name: "exit",
      kind: "archive-agent",
    });
    expect(resolveClientSlashCommand({ text: "/q", hasAttachments: false })).toMatchObject({
      name: "exit",
      kind: "archive-agent",
    });
    expect(resolveClientSlashCommand({ text: "/clear", hasAttachments: false })).toMatchObject({
      name: "clear",
      kind: "replace-agent-with-draft",
    });
    expect(resolveClientSlashCommand({ text: "/new", hasAttachments: false })).toMatchObject({
      name: "clear",
      kind: "replace-agent-with-draft",
    });
    expect(
      resolveClientSlashCommand({ text: "/orchestration", hasAttachments: false }),
    ).toMatchObject({
      name: "orchestration",
      kind: "open-orchestration",
      execution: "immediate",
    });
    expect(
      resolveClientSlashCommand({ text: "/orchestrate", hasAttachments: false }),
    ).toMatchObject({
      name: "orchestration",
      kind: "open-orchestration",
    });
  });

  it("leaves provider commands, arguments, and ordinary messages alone", () => {
    expect(resolveClientSlashCommand({ text: "/clear now", hasAttachments: false })).toBeNull();
    expect(resolveClientSlashCommand({ text: "/quit now", hasAttachments: false })).toBeNull();
    expect(
      resolveClientSlashCommand({ text: "/provider-command", hasAttachments: false }),
    ).toBeNull();
    expect(resolveClientSlashCommand({ text: "hello /quit", hasAttachments: false })).toBeNull();
  });

  it("refuses commands that would archive a draft holding attachments", () => {
    expect(resolveClientSlashCommand({ text: "/quit", hasAttachments: true })).toBeNull();
    expect(resolveClientSlashCommand({ text: "/exit", hasAttachments: true })).toBeNull();
    expect(resolveClientSlashCommand({ text: "/clear", hasAttachments: true })).toBeNull();
    expect(resolveClientSlashCommand({ text: "/new", hasAttachments: true })).toBeNull();
  });

  it("still opens Orchestrate with attachments, because its run sends them", () => {
    expect(
      resolveClientSlashCommand({ text: "/orchestration", hasAttachments: true }),
    ).toMatchObject({ name: "orchestration", kind: "open-orchestration" });
    expect(resolveClientSlashCommand({ text: "/orchestrate", hasAttachments: true })).toMatchObject(
      { name: "orchestration" },
    );
    expect(
      resolveClientSlashCommand({ text: "/orchestration now", hasAttachments: true }),
    ).toBeNull();
  });
});

describe("resolveOrchestrationTaskSeed", () => {
  it("keeps the task a person already wrote and drops the command they used", () => {
    expect(resolveOrchestrationTaskSeed("Fix the login redirect")).toBe("Fix the login redirect");
    expect(resolveOrchestrationTaskSeed("Fix CI /orchestrate")).toBe("Fix CI");
    expect(resolveOrchestrationTaskSeed("Fix CI /orchestration  ")).toBe("Fix CI");
    expect(resolveOrchestrationTaskSeed("Fix CI /or")).toBe("Fix CI");
    expect(resolveOrchestrationTaskSeed("Fix CI\n/orch")).toBe("Fix CI");
    expect(resolveOrchestrationTaskSeed("/orchestrate Fix CI")).toBe("Fix CI");
    expect(resolveOrchestrationTaskSeed("  Fix CI  /orchestration  ")).toBe("Fix CI");
    expect(resolveOrchestrationTaskSeed("Review the diff\nthen /orchestrate\n")).toBe(
      "Review the diff\nthen",
    );
  });

  it("seeds nothing for a bare command and leaves other text alone", () => {
    expect(resolveOrchestrationTaskSeed("/orchestrate")).toBe("");
    expect(resolveOrchestrationTaskSeed("  /orchestration  ")).toBe("");
    expect(resolveOrchestrationTaskSeed("/or")).toBe("");
    expect(resolveOrchestrationTaskSeed("")).toBe("");
    expect(resolveOrchestrationTaskSeed("/clear")).toBe("/clear");
    expect(resolveOrchestrationTaskSeed("Look at src/orchestrate.ts")).toBe(
      "Look at src/orchestrate.ts",
    );
    expect(resolveOrchestrationTaskSeed("Ask about /orchestration as a concept")).toBe(
      "Ask about /orchestration as a concept",
    );
  });
});

describe("buildDraftAgentSetup", () => {
  it("builds draft setup from the active agent snapshot", () => {
    expect(buildDraftAgentSetup(createAgent())).toEqual({
      provider: "codex",
      cwd: "/repo",
      modeId: "mode-current",
      model: "agent-model",
      thinkingOptionId: "think-hard",
      providerOptions: {
        "web-search": true,
        effort: "high",
      },
    });
  });

  it("falls back to runtime model setup when top-level fields are absent", () => {
    expect(
      buildDraftAgentSetup(
        createAgent({
          currentModeId: null,
          model: null,
          thinkingOptionId: null,
        }),
      ),
    ).toMatchObject({
      modeId: "runtime-mode",
      model: "runtime-model",
      thinkingOptionId: "runtime-thinking",
    });
  });
});

describe("side question command", () => {
  it("is offered by the menu and inserts rather than runs", () => {
    const command = CLIENT_SLASH_COMMANDS.find((entry) => entry.name === "btw");
    expect(command).toMatchObject({ kind: "side-question", execution: "insert" });
    expect(resolveClientSlashCommand({ text: "/btw why?", hasAttachments: false })).toBeNull();
  });
});
