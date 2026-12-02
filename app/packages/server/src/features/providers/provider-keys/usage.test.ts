import { expect, test, vi } from "vitest";
import type { MutableDaemonConfig, UsageReportEntry } from "@getpaseo/protocol/messages";
import { toUsageReportWire, UsageReportEntrySchema } from "@getpaseo/protocol/messages";
import { listSavedConnectionUsage } from "./usage.js";

function fixture() {
  const config = {
    providers: {
      "direct-key-openai": {
        extends: "codex",
        label: "Production API",
        enabled: true,
        params: { ambleDirectKey: true },
        env: { OPENAI_API_KEY: "secret-key" },
      },
      "cli-account-one": {
        extends: "codex",
        label: "Work login",
        enabled: true,
        params: { ambleCliAccount: true },
        env: { CODEX_HOME: "/private/work" },
      },
      "cli-account-two": {
        extends: "codex",
        label: "Work alias",
        enabled: true,
        params: { ambleCliAccount: true },
        env: { CODEX_HOME: "/private/work" },
      },
      "cli-account-off": {
        extends: "claude",
        label: "Old login",
        enabled: false,
        params: { ambleCliAccount: true },
        env: { CLAUDE_CONFIG_DIR: "/private/old" },
      },
    },
  } as unknown as MutableDaemonConfig;
  const report: UsageReportEntry = {
    id: "codex:work",
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label: "work@example.test" },
    fetchedAt: "2026-10-02T00:00:00Z",
    report: { status: "available", windows: [{ id: "week", label: "Weekly", usedPct: 42 }] },
  };
  const runtime = {
    resolveUsageReference: vi.fn(async () => report.id as string | null),
    listUsageReports: vi.fn(async () => [report]),
  };
  return { config, runtime, paseoHome: "/private/lyre" };
}

test("discovers idle saved accounts, deduplicates allowance, and never gives an API key a subscription quota", async () => {
  const input = fixture();
  const reports = await listSavedConnectionUsage(input);
  expect(reports).toHaveLength(3);
  expect(input.runtime.resolveUsageReference.mock.calls).toEqual([
    [{ source: "codex", input: { codexHome: "/private/work" } }],
    [{ source: "codex", input: { codexHome: "/private/work" } }],
  ]);
  const quota = reports.find((report) => report.id === "codex:work");
  expect(quota?.report.status).toBe("available");
  if (quota?.report.status !== "available") throw new Error("Expected the exact account quota");
  expect(quota.report.details?.map((detail) => detail.value)).toEqual(["Work login", "Work alias"]);
  expect(reports.find((report) => report.account.label === "Production API")?.report).toMatchObject(
    { status: "unavailable", problem: { kind: "no_quota" } },
  );
  expect(JSON.stringify(reports)).not.toMatch(/secret-key|\/private\//);
});

test("refreshes only the requested account and removes a deleted profile", async () => {
  const input = fixture();
  const reports = await listSavedConnectionUsage({
    ...input,
    reportIds: ["saved-connection:direct-key-openai"],
    forceRefresh: true,
  });
  expect(reports).toHaveLength(1);
  expect(input.runtime.listUsageReports).not.toHaveBeenCalled();
  delete input.config.providers["direct-key-openai"];
  expect(
    await listSavedConnectionUsage({ ...input, reportIds: ["saved-connection:direct-key-openai"] }),
  ).toEqual([]);
});

test("an account without credentials stays visible without a fabricated quota", async () => {
  const input = fixture();
  input.runtime.resolveUsageReference.mockResolvedValue(null);
  const reports = await listSavedConnectionUsage(input);
  expect(reports).toHaveLength(4);
  expect(
    reports.every(
      (report) =>
        report.report.status === "unavailable" &&
        report.report.problem.kind === "no_quota" &&
        !toUsageReportWire(report.report).windows.length,
    ),
  ).toBe(true);
});

test("OpenCode Go uses the exact saved key and keeps it host-private", async () => {
  const input = fixture();
  input.config.providers = {
    "direct-key-go": {
      extends: "opencode",
      label: "Go key",
      enabled: true,
      params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-go" },
      env: { OPENCODE_API_KEY: "go-secret" },
    },
  };
  await listSavedConnectionUsage(input);
  expect(input.runtime.resolveUsageReference).toHaveBeenCalledWith({
    source: "opencode-go",
    input: { apiKey: "go-secret" },
  });
});

test("an older OpenCode Go key without public metadata still resolves its exact account", async () => {
  const input = fixture();
  input.config.providers = {
    "direct-key-legacy-go": {
      extends: "opencode",
      label: "SecondAccount",
      enabled: true,
      params: {},
      env: {
        OPENCODE_API_KEY: "legacy-go-secret",
        LYRE_DIRECT_OPENCODE_PROVIDER: "opencode-go",
        LYRE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
      },
    },
  };
  const reports = await listSavedConnectionUsage(input);
  expect(input.runtime.resolveUsageReference).toHaveBeenCalledWith({
    source: "opencode-go",
    input: { apiKey: "legacy-go-secret" },
  });
  expect(reports).toHaveLength(1);
  expect(reports[0]?.account.label).toContain("SecondAccount");
  expect(JSON.stringify(reports)).not.toContain("legacy-go-secret");
});

test("reuses a report already refreshed by discovery and redacts private source errors", async () => {
  const input = fixture();
  const existing = {
    ...(await input.runtime.listUsageReports())[0],
    report: { status: "error" as const, error: "/private/work secret-key" },
  };
  input.runtime.listUsageReports.mockClear();
  const reports = await listSavedConnectionUsage({
    ...input,
    existingReports: [existing],
    forceRefresh: true,
  });
  expect(input.runtime.listUsageReports).not.toHaveBeenCalled();
  expect(JSON.stringify(reports)).not.toMatch(/secret-key|\/private\//);
  expect(reports.find((report) => report.id === existing.id)?.report.status).toBe("error");
});

test("unavailable saved accounts retain aliases and redact private structured diagnostics", async () => {
  const input = fixture();
  const report = (await input.runtime.listUsageReports())[0];
  const reports = await listSavedConnectionUsage({
    ...input,
    existingReports: [
      {
        ...report,
        report: {
          status: "unavailable",
          problem: { kind: "no_quota", detail: "/private/work secret-key" },
        },
      },
    ],
  });
  const saved = reports.find((entry) => entry.id === report.id)!;
  expect(saved.account.label).toContain("Work login");
  expect(saved.account.label).toContain("Work alias");
  expect(saved.report.status).toBe("unavailable");
  expect(JSON.stringify(reports)).not.toMatch(/secret-key|\/private\//);
  for (const entry of reports) expect(UsageReportEntrySchema.safeParse(entry).success).toBe(true);
  expect(toUsageReportWire(saved.report)).toMatchObject({
    status: "unavailable",
    windows: [],
    problem: { kind: "no_quota" },
  });
  expect(JSON.stringify(reports.find((entry) => entry.account.label === "Old login"))).toContain(
    "paused",
  );
});

test("error reports keep every saved account name while denying provider diagnostic disclosure", async () => {
  const input = fixture();
  const original = (await input.runtime.listUsageReports())[0];
  const reports = await listSavedConnectionUsage({
    ...input,
    existingReports: [
      { ...original, report: { status: "error", error: "/private/work secret-key" } },
    ],
  });
  const saved = reports.find((entry) => entry.id === original.id)!;
  expect(saved.account.label).toContain("Work login");
  expect(saved.account.label).toContain("Work alias");
  expect(saved.report).toEqual({
    status: "error",
    error:
      "Unable to load usage for this account. Check its connection in AI & agents, then refresh.",
  });
  expect(JSON.stringify(reports)).not.toMatch(/secret-key|\/private\//);
});

test("names the real reason when a saved OpenCode Go key has no usage", async () => {
  const config = {
    providers: {
      "direct-key-go": {
        extends: "opencode",
        label: "Go key",
        enabled: true,
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-go" },
        env: { OPENCODE_API_KEY: "secret-key" },
      },
      "direct-key-zen": {
        extends: "opencode",
        label: "Zen key",
        enabled: true,
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-zen" },
        env: { OPENCODE_API_KEY: "secret-key" },
      },
    },
  } as unknown as MutableDaemonConfig;
  const runtime = {
    resolveUsageReference: vi.fn(async () => null),
    listUsageReports: vi.fn(async () => []),
  };
  const reports = await listSavedConnectionUsage({ config, paseoHome: "/private/lyre", runtime });
  expect(runtime.resolveUsageReference).toHaveBeenCalledWith({
    source: "opencode-go",
    input: { apiKey: "secret-key" },
  });
  const detail = (label: string) => {
    const r = reports.find((x) => x.account.label === label)?.report;
    return r?.status === "unavailable" && r.problem.kind === "no_quota" ? r.problem.detail : "";
  };
  expect(detail("Go key")).toContain("could not match this key to an OpenCode Go account");
  expect(detail("Zen key")).toContain("OpenCode Zen does not report usage for API keys");
  expect(JSON.stringify(reports)).not.toContain("secret-key");
});

test("keeps the OpenCode Go source's own key-expired copy but redacts other source details", async () => {
  const input = fixture();
  const original = (await input.runtime.listUsageReports())[0];
  const withDetail = async (sourceId: string, detail: string) =>
    (
      await listSavedConnectionUsage({
        ...input,
        existingReports: [
          {
            ...original,
            sourceId,
            report: { status: "unavailable", problem: { kind: "no_quota", detail } },
          },
        ],
      })
    ).find((entry) => entry.id === original.id)!.report;
  const expired = "OpenCode Go key expired. Replace the key in AI & agents > Connections.";
  expect(await withDetail("opencode-go", expired)).toMatchObject({
    problem: { kind: "no_quota", detail: expired },
  });
  // Negative controls: another source, or unprefixed text, stays redacted.
  expect(JSON.stringify(await withDetail("codex", expired))).not.toContain("key expired");
  expect(JSON.stringify(await withDetail("opencode-go", "secret-key /private/x"))).not.toMatch(
    /secret-key|private/,
  );
});

test("saved Claude and Codex sign-ins report usage with no chat loaded", async () => {
  const { UsageSourceRegistry } = await import("../../../server/plugins/usage-sources/index.js");
  const claude = await import("../../../../../../plugins/claude-usage-source/server/usage.js");
  const { inputSchema: claudeInput } =
    await import("../../../../../../plugins/claude-usage-source/shared/input.js");
  const codex = await import("../../../../../../plugins/codex-usage-source/server/usage.js");
  const { inputSchema: codexInput } =
    await import("../../../../../../plugins/codex-usage-source/shared/input.js");
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "saved-usage-"));
  try {
    const dirs = Object.fromEntries(
      ["claude-a", "claude-b", "claude-expired", "claude-missing", "codex-work"].map((name) => [
        name,
        join(root, name),
      ]),
    );
    await Promise.all(Object.values(dirs).map((dir) => mkdir(dir)));
    const claudeLogin = (dir: string, accessToken: string, expiresAt?: number) =>
      writeFile(
        join(dir, ".credentials.json"),
        JSON.stringify({ claudeAiOauth: { accessToken, expiresAt } }),
      );
    await claudeLogin(dirs["claude-a"]!, "saved-usage-token-a");
    await claudeLogin(dirs["claude-b"]!, "saved-usage-token-b");
    await claudeLogin(dirs["claude-expired"]!, "saved-usage-token-x", Date.now() - 3_600_000);
    await writeFile(
      join(dirs["codex-work"]!, "auth.json"),
      JSON.stringify({ tokens: { access_token: "saved-usage-codex", account_id: "work" } }),
    );

    const calls: string[] = [];
    const fetchApi: typeof fetch = async (url, init) => {
      const token = new Headers(init?.headers).get("Authorization")?.split(" ")[1] ?? "";
      const account = token.replace("saved-usage-token-", "");
      if (String(url).endsWith("/profile"))
        return Response.json({
          account: { uuid: `user-${account}`, email: `${account}@example.test` },
          organization: { uuid: "org" },
        });
      calls.push(token);
      if (token === "saved-usage-codex")
        return Response.json({
          rate_limit: { primary_window: { used_percent: 5, limit_window_seconds: 18_000 } },
        });
      return Response.json({ five_hour: { utilization: account === "a" ? 17 : 63 } });
    };
    const lookup = { home: root, env: {}, platform: "linux" as const };
    // No agents are loaded: every saved account must resolve on its own.
    const registry = new UsageSourceRegistry(Date.now, 300_000, { warn: () => {} });
    registry.register({
      id: "claude",
      label: "Claude",
      discover: (scope) => claude.discover(scope, lookup, fetchApi),
      fetch: (input) => claude.fetchUsage(claudeInput.parse(input), fetchApi, lookup),
    });
    registry.register({
      id: "codex",
      label: "Codex",
      discover: (scope) => codex.discover(scope, lookup),
      fetch: (input) => codex.fetchUsage(codexInput.parse(input), fetchApi, lookup),
    });

    const account = (provider: string, label: string, env: Record<string, string>) => ({
      extends: provider,
      label,
      enabled: true,
      params: { ambleCliAccount: true },
      env,
    });
    const config = {
      providers: {
        "cli-account-a": account("claude", "Personal", { CLAUDE_CONFIG_DIR: dirs["claude-a"]! }),
        "cli-account-a-alias": account("claude", "Personal alias", {
          CLAUDE_CONFIG_DIR: dirs["claude-a"]!,
        }),
        "cli-account-b": account("claude", "Work", { CLAUDE_CONFIG_DIR: dirs["claude-b"]! }),
        "cli-account-expired": account("claude", "Old", {
          CLAUDE_CONFIG_DIR: dirs["claude-expired"]!,
        }),
        "cli-account-missing": account("claude", "Gone", {
          CLAUDE_CONFIG_DIR: dirs["claude-missing"]!,
        }),
        "cli-account-codex": account("codex", "Codex work", { CODEX_HOME: dirs["codex-work"]! }),
        "cli-account-api-key": account("claude", "Keyed", {
          CLAUDE_CONFIG_DIR: dirs["claude-a"]!,
          ANTHROPIC_API_KEY: "secret-key",
        }),
      },
    } as unknown as MutableDaemonConfig;
    const runtime = {
      resolveUsageReference: (reference: Parameters<typeof registry.resolveReference>[0]) =>
        registry.resolveReference(reference),
      listUsageReports: (options: { reportIds: string[]; forceRefresh?: boolean }) =>
        registry.listReports(options),
    };
    const list = async (forceRefresh?: boolean) => {
      const reports = await listSavedConnectionUsage({
        config,
        paseoHome: root,
        runtime,
        forceRefresh,
      });
      return Object.fromEntries(
        reports.map((entry) => {
          const report = entry.report;
          let value: unknown;
          if (report.status === "available") value = report.windows[0]?.usedPct;
          else if (report.status === "unavailable")
            value =
              report.problem.kind === "no_quota" ? report.problem.detail : report.problem.kind;
          else value = report.error;
          return [entry.account.label, value];
        }),
      );
    };
    const missing =
      "Sign-in account. Enabled. Amble could not find this account's sign-in. Sign in again in AI & agents.";
    const expected = {
      "a@example.test · Personal · Personal alias": 17,
      "b@example.test · Work": 63,
      Old: "expired",
      Gone: missing,
      "Codex work": 5,
      Keyed: missing,
    };

    expect(await list()).toEqual(expected);
    expect(calls.sort()).toEqual([
      "saved-usage-codex",
      "saved-usage-token-a",
      "saved-usage-token-b",
    ]);
    // A second listing reuses the same reports; a forced refresh fetches them again.
    expect(await list()).toEqual(expected);
    expect(calls).toHaveLength(3);
    expect(await list(true)).toEqual(expected);
    expect(calls).toHaveLength(6);
    // Signing out removes the account instead of reporting stale usage.
    await rm(join(dirs["claude-b"]!, ".credentials.json"));
    expect(await list(true)).toMatchObject({ Work: missing });
    expect(calls).not.toContain("secret-key");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
