import { describe, expect, it, vi } from "vitest";
import type { AgentSessionConfig } from "@getpaseo/protocol/agent-types";
import {
  AgentIntakeUnavailableError,
  AGENT_INTAKE_SUMMARY_MAX_CHARS,
  buildAgentIntakeSeed,
  boundAgentIntakeText,
  createAgentTaskFromIntake,
  createAgentTaskFromSource,
  parseAgentIntakeSource,
  resolveAgentIntake,
  type AgentIntakeCreateClient,
  type AgentIntakeForgeSearchClient,
  type AgentIntakeResolution,
  type AgentIntakeSourceParse,
} from "@/features/agent-session/agent-intake";

const GITHUB_REMOTE = "https://github.com/acme/widgets.git";
const GITLAB_REMOTE = "git@gitlab.com:group/sub/repo.git";

function expectSource(parsed: AgentIntakeSourceParse) {
  if (parsed.status !== "ok") {
    throw new Error(`expected ok, got ${parsed.status}: ${JSON.stringify(parsed)}`);
  }
  return parsed.source;
}

function searchClient(
  payload: Awaited<ReturnType<AgentIntakeForgeSearchClient["searchForge"]>>,
): AgentIntakeForgeSearchClient & { searchForge: ReturnType<typeof vi.fn> } {
  return { searchForge: vi.fn(async () => payload) };
}

function resolvedResolution(): AgentIntakeResolution {
  const parsed = expectSource(
    parseAgentIntakeSource({
      text: "https://github.com/acme/widgets/pull/42",
      remoteUrl: GITHUB_REMOTE,
    }),
  );
  return {
    status: "resolved",
    source: parsed,
    reference: parsed.kind === "forge" ? parsed.reference : null,
    summary: null,
    seed: buildAgentIntakeSeed(parsed, null),
  };
}

describe("agent intake reference resolution", () => {
  it("resolves a pull request URL for the workspace repository", () => {
    const source = expectSource(
      parseAgentIntakeSource({
        text: "Fixes https://github.com/acme/widgets/pull/42 please",
        remoteUrl: GITHUB_REMOTE,
      }),
    );
    expect(source).toEqual({
      kind: "forge",
      text: "Fixes https://github.com/acme/widgets/pull/42 please",
      reference: {
        kind: "change_request",
        forge: "github",
        host: "github.com",
        projectPath: "acme/widgets",
        number: 42,
        url: "https://github.com/acme/widgets/pull/42",
      },
    });
  });

  it("resolves an issue URL and a nested GitLab merge request", () => {
    const issue = expectSource(
      parseAgentIntakeSource({
        text: "https://github.com/acme/widgets/issues/7",
        remoteUrl: GITHUB_REMOTE,
      }),
    );
    expect(issue.kind === "forge" && issue.reference.kind).toBe("issue");

    const mr = expectSource(
      parseAgentIntakeSource({
        text: "https://gitlab.com/group/sub/repo/-/merge_requests/3",
        remoteUrl: GITLAB_REMOTE,
      }),
    );
    expect(mr).toMatchObject({
      kind: "forge",
      reference: {
        kind: "change_request",
        forge: "gitlab",
        projectPath: "group/sub/repo",
        number: 3,
      },
    });
  });

  it("treats a plain team message as a message source", () => {
    const source = expectSource(
      parseAgentIntakeSource({
        text: "Please look into the flaky checkout test",
        remoteUrl: GITHUB_REMOTE,
        label: "Jon's laptop",
      }),
    );
    expect(source).toEqual({
      kind: "message",
      text: "Please look into the flaky checkout test",
      label: "Jon's laptop",
    });
  });

  it("keeps a non-reference URL as message text", () => {
    const source = expectSource(
      parseAgentIntakeSource({
        text: "See https://example.com/guide/2 for context",
        remoteUrl: GITHUB_REMOTE,
      }),
    );
    expect(source.kind).toBe("message");
  });

  it("builds an explicit reference from a workspace remote", () => {
    const source = expectSource(
      parseAgentIntakeSource({
        text: "",
        remoteUrl: GITHUB_REMOTE,
        reference: { kind: "change_request", number: 7 },
      }),
    );
    expect(source).toMatchObject({
      kind: "forge",
      reference: {
        kind: "change_request",
        forge: "github",
        projectPath: "acme/widgets",
        number: 7,
        url: "https://github.com/acme/widgets/pull/7",
      },
    });
  });

  it("reports an unsupported provider for an unsupported remote", () => {
    const parsed = parseAgentIntakeSource({
      text: "https://bitbucket.org/team/repo/pull-requests/5",
      remoteUrl: "git@bitbucket.org:team/repo.git",
    });
    expect(parsed).toMatchObject({
      status: "unavailable",
      code: "unsupported_provider",
      host: "bitbucket.org",
    });
  });

  it("reports a foreign repository link explicitly", () => {
    const parsed = parseAgentIntakeSource({
      text: "https://github.com/other/project/pull/9",
      remoteUrl: GITHUB_REMOTE,
    });
    expect(parsed).toMatchObject({
      status: "unavailable",
      code: "foreign_repository",
      host: "github.com",
    });
  });

  it("rejects empty input", () => {
    expect(parseAgentIntakeSource({ text: "   " })).toMatchObject({
      status: "unavailable",
      code: "invalid_source",
    });
  });
});

describe("agent intake seed construction", () => {
  it("seeds a forge task with the reference, bounded summary and labels", () => {
    const source = expectSource(
      parseAgentIntakeSource({
        text: "https://github.com/acme/widgets/pull/42",
        remoteUrl: GITHUB_REMOTE,
      }),
    );
    const seed = buildAgentIntakeSeed(source, {
      title: "Fix flaky checkout",
      state: "OPEN",
      labels: ["bug", "urgent"],
      url: "https://github.com/acme/widgets/pull/42",
      body: "The checkout test fails intermittently.",
    });
    expect(seed.title).toBe("#42 Fix flaky checkout");
    expect(seed.prompt).toContain("Reference: https://github.com/acme/widgets/pull/42");
    expect(seed.prompt).toContain("Repository: github.com/acme/widgets");
    expect(seed.prompt).toContain("State: OPEN");
    expect(seed.prompt).toContain("Labels: bug, urgent");
    expect(seed.prompt).toContain("The checkout test fails intermittently.");
    expect(seed.reference?.number).toBe(42);
  });

  it("bounds body text and strips control characters", () => {
    const bounded = boundAgentIntakeText(`a\u0000b\n\n  c${"x".repeat(5000)}`);
    expect(bounded).not.toBeNull();
    expect(bounded).not.toContain("\u0000");
    expect(bounded?.length).toBeLessThanOrEqual(AGENT_INTAKE_SUMMARY_MAX_CHARS);
    expect(bounded?.endsWith("…")).toBe(true);
  });

  it("seeds a message task without a forge reference", () => {
    const source = expectSource(
      parseAgentIntakeSource({ text: "Ship the billing fix tonight", label: "Sam" }),
    );
    const seed = buildAgentIntakeSeed(source, null);
    expect(seed.reference).toBeNull();
    expect(seed.prompt).toContain("shared by Sam");
    expect(seed.prompt).toContain("Ship the billing fix tonight");
  });
});

describe("agent intake resolution", () => {
  it("resolves a message without contacting the host", async () => {
    const client = searchClient({ items: [], authState: "authenticated", error: null });
    const resolution = await resolveAgentIntake({
      client,
      cwd: "/repo",
      text: "Standup: take the flaky test",
    });
    expect(resolution.status).toBe("resolved");
    expect(client.searchForge).not.toHaveBeenCalled();
  });

  it("resolves a forge reference through the existing search RPC", async () => {
    const client = searchClient({
      items: [
        {
          kind: "change_request",
          forge: "github",
          number: 42,
          title: "Fix flaky checkout",
          url: "https://github.com/acme/widgets/pull/42",
          state: "OPEN",
          body: "Intermittent failure.",
          labels: ["bug"],
        },
      ],
      authState: "authenticated",
      error: null,
    });
    const resolution = await resolveAgentIntake({
      client,
      cwd: "/repo",
      text: "https://github.com/acme/widgets/pull/42",
      remoteUrl: GITHUB_REMOTE,
    });
    expect(client.searchForge).toHaveBeenCalledWith({
      cwd: "/repo",
      query: "42",
      limit: 20,
      kinds: ["change_request"],
    });
    expect(resolution.status).toBe("resolved");
    if (resolution.status !== "resolved") return;
    expect(resolution.summary?.title).toBe("Fix flaky checkout");
    expect(resolution.seed.prompt).toContain("Intermittent failure.");
    expect(resolution.reference?.forge).toBe("github");
  });

  it("honestly reports unauthenticated, cli_missing and no_remote", async () => {
    const cases = [
      { authState: "unauthenticated", code: "unauthenticated" },
      { authState: "cli_missing", code: "cli_missing" },
      { authState: "no_remote", code: "no_remote" },
    ] as const;
    for (const testCase of cases) {
      const resolution = await resolveAgentIntake({
        client: searchClient({ items: [], authState: testCase.authState, error: null }),
        cwd: "/repo",
        text: "https://github.com/acme/widgets/pull/42",
        remoteUrl: GITHUB_REMOTE,
      });
      expect(resolution).toMatchObject({ status: "unavailable", code: testCase.code });
    }
  });

  it("reports an unreachable forge instead of hanging when the client throws", async () => {
    const client: AgentIntakeForgeSearchClient = {
      searchForge: vi.fn(async () => {
        throw new Error("socket closed");
      }),
    };
    const resolution = await resolveAgentIntake({
      client,
      cwd: "/repo",
      text: "https://github.com/acme/widgets/pull/42",
      remoteUrl: GITHUB_REMOTE,
    });
    expect(resolution).toMatchObject({ status: "unavailable", code: "unreachable" });
  });

  it("reports not_found when the forge answers with no matching item", async () => {
    const resolution = await resolveAgentIntake({
      client: searchClient({ items: [], authState: "authenticated", error: null }),
      cwd: "/repo",
      text: "https://github.com/acme/widgets/pull/42",
      remoteUrl: GITHUB_REMOTE,
    });
    expect(resolution).toMatchObject({ status: "unavailable", code: "not_found" });
  });

  it("does not contact the host for an unsupported provider", async () => {
    const client = searchClient({ items: [], authState: "authenticated", error: null });
    const resolution = await resolveAgentIntake({
      client,
      cwd: "/repo",
      text: "https://bitbucket.org/team/repo/pull-requests/5",
      remoteUrl: "git@bitbucket.org:team/repo.git",
    });
    expect(resolution).toMatchObject({ status: "unavailable", code: "unsupported_provider" });
    expect(client.searchForge).not.toHaveBeenCalled();
  });
});

describe("agent intake task creation", () => {
  const config: AgentSessionConfig = { provider: "claude", cwd: "/repo" };

  it("creates an ordinary task through the existing create path", async () => {
    const createAgent = vi.fn(
      async (_options: Parameters<AgentIntakeCreateClient["createAgent"]>[0]) => ({
        id: "agent-1",
      }),
    );
    const result = await createAgentTaskFromIntake(
      { createAgent },
      { config, workspaceId: "ws-1", resolution: resolvedResolution() },
    );
    expect(result).toEqual({ agentId: "agent-1" });
    expect(createAgent).toHaveBeenCalledTimes(1);
    const call = createAgent.mock.calls[0]?.[0];
    expect(call).toMatchObject({
      config,
      workspaceId: "ws-1",
      confirmRemoteAgent: true,
    });
    expect(call?.initialPrompt).toContain("#42");
  });

  it("refuses to create a task from an unavailable resolution", async () => {
    const createAgent = vi.fn(async () => ({ id: "agent-1" }));
    await expect(
      createAgentTaskFromIntake(
        { createAgent },
        {
          config,
          resolution: { status: "unavailable", code: "unauthenticated", message: "Sign in." },
        },
      ),
    ).rejects.toBeInstanceOf(AgentIntakeUnavailableError);
    expect(createAgent).not.toHaveBeenCalled();
  });
});

describe("agent intake composed task creation", () => {
  const config: AgentSessionConfig = { provider: "claude", cwd: "/repo" };

  function forgeItem() {
    return {
      kind: "change_request",
      forge: "github",
      number: 42,
      title: "Fix flaky checkout",
      url: "https://github.com/acme/widgets/pull/42",
      state: "OPEN",
      body: "Intermittent failure.",
      labels: ["bug"],
    };
  }

  function forgeSearch(payload: { items: unknown[]; authState: string; error: string | null }) {
    return vi.fn(async () => payload);
  }

  it("resolves a linked pull request and creates an ordinary task in one call", async () => {
    const searchForge = forgeSearch({
      items: [forgeItem()],
      authState: "authenticated",
      error: null,
    });
    const createAgent = vi.fn(
      async (_options: Parameters<AgentIntakeCreateClient["createAgent"]>[0]) => ({
        id: "agent-7",
      }),
    );
    const result = await createAgentTaskFromSource(
      { searchForge, createAgent },
      {
        config,
        cwd: "/repo",
        workspaceId: "ws-1",
        text: "https://github.com/acme/widgets/pull/42",
        remoteUrl: GITHUB_REMOTE,
      },
    );
    expect(result.status).toBe("created");
    if (result.status !== "created") return;
    expect(result.agentId).toBe("agent-7");
    expect(result.resolution.reference?.number).toBe(42);
    expect(result.resolution.summary?.title).toBe("Fix flaky checkout");
    expect(createAgent).toHaveBeenCalledTimes(1);
    expect(createAgent.mock.calls[0]?.[0]).toMatchObject({
      config,
      workspaceId: "ws-1",
      confirmRemoteAgent: true,
    });
    expect(createAgent.mock.calls[0]?.[0]?.initialPrompt).toContain("#42");
  });

  it("creates a message task without contacting the forge", async () => {
    const searchForge = forgeSearch({ items: [], authState: "authenticated", error: null });
    const createAgent = vi.fn(async () => ({ id: "agent-1" }));
    const result = await createAgentTaskFromSource(
      { searchForge, createAgent },
      { config, cwd: "/repo", text: "Standup: take the flaky test tonight" },
    );
    expect(result).toMatchObject({ status: "created", agentId: "agent-1" });
    expect(searchForge).not.toHaveBeenCalled();
    expect(createAgent).toHaveBeenCalledTimes(1);
  });

  it("returns the typed denial and creates nothing for an unsupported provider", async () => {
    const searchForge = forgeSearch({ items: [], authState: "authenticated", error: null });
    const createAgent = vi.fn(async () => ({ id: "agent-1" }));
    const result = await createAgentTaskFromSource(
      { searchForge, createAgent },
      {
        config,
        cwd: "/repo",
        text: "https://bitbucket.org/team/repo/pull-requests/5",
        remoteUrl: "git@bitbucket.org:team/repo.git",
      },
    );
    expect(result).toMatchObject({ status: "unavailable", code: "unsupported_provider" });
    expect(searchForge).not.toHaveBeenCalled();
    expect(createAgent).not.toHaveBeenCalled();
  });

  it("reports create_failed when the host creation throws", async () => {
    const searchForge = forgeSearch({ items: [], authState: "authenticated", error: null });
    const createAgent = vi.fn(async () => {
      throw new Error("daemon offline");
    });
    const result = await createAgentTaskFromSource(
      { searchForge, createAgent },
      { config, cwd: "/repo", text: "Standup: take the flaky test tonight" },
    );
    expect(result).toMatchObject({ status: "unavailable", code: "create_failed" });
  });
});
