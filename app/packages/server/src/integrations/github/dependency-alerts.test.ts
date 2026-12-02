import { describe, expect, it, vi } from "vitest";
import { createGitHubDependencyAlertsReader, parseDependencyAlerts } from "./dependency-alerts.js";

const stamp = "2026-10-24T12:00:00Z";
function alert(number = 1, severity = "high") {
  return {
    number,
    state: "open",
    updated_at: stamp,
    dependency: {
      package: { name: "example", ecosystem: "npm" },
      manifest_path: "package-lock.json",
      scope: "runtime",
    },
    security_advisory: {
      ghsa_id: "GHSA-abcd-1234-abcd",
      summary: "A test vulnerability",
      severity,
    },
    security_vulnerability: {
      vulnerable_version_range: "<2",
      first_patched_version: { identifier: "2.0.0" },
    },
  };
}
const origin = "git@github.com:owner/repo.git";
describe("dependency alerts GitHub integration", () => {
  it("uses a bounded fixed GET, existing CLI identity, and rechecks the exact origin", async () => {
    const run = vi.fn(async () => JSON.stringify([alert()]));
    const readOrigin = vi.fn(async () => origin);
    const reader = createGitHubDependencyAlertsReader({
      run,
      readOrigin,
      resolveCli: async () => "gh",
      now: () => stamp,
    });
    expect(await reader.read("/approved", new AbortController().signal, () => true)).toMatchObject({
      repository: "owner/repo",
      alerts: [{ package: "example" }],
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "api",
        "--hostname",
        "github.com",
        "--method",
        "GET",
        "repos/owner/repo/dependabot/alerts?state=open&per_page=51&sort=updated&direction=desc",
        "--header",
        "Accept: application/vnd.github+json",
        "--header",
        "X-GitHub-Api-Version: 2022-11-28",
      ],
      expect.objectContaining({ cwd: "/approved" }),
    );
    expect(readOrigin).toHaveBeenCalledTimes(2);
  });
  it("sorts by reported severity, retains unknown scope and marks partial results", () => {
    const data = Array.from({ length: 51 }, (_, i) => alert(i + 1, i === 1 ? "critical" : "low"));
    const result = parseDependencyAlerts(JSON.stringify(data), "owner/repo", stamp);
    expect(result.limited).toBe(true);
    expect(result.alerts).toHaveLength(50);
    expect(result.alerts[0]?.number).toBe(2);
    const missing = alert();
    delete (missing.dependency as { scope?: string }).scope;
    expect(
      parseDependencyAlerts(JSON.stringify([missing]), "owner/repo", stamp).alerts[0]?.scope,
    ).toBe("unknown");
  });
  it.each([
    "{}",
    "not json",
    JSON.stringify([alert(), alert()]),
    JSON.stringify(Array.from({ length: 52 }, (_, i) => alert(i + 1))),
    " ".repeat(1024 * 1024 + 1),
  ])("rejects invalid, duplicate or oversized payload %#", (payload) => {
    expect(() => parseDependencyAlerts(payload, "owner/repo", stamp)).toThrow(
      "DEPENDENCY_ALERTS_INVALID_RESPONSE",
    );
  });
  it.each([
    "https://evil.example/owner/repo",
    "https://github.example/owner/repo",
    "-bad",
    "https://github.com/owner/repo/../../other",
    "git@github.com:../repo.git",
    "git@github.com:owner/...git",
  ])("does not call authenticated API for unsupported remote %s", async (remote) => {
    const run = vi.fn();
    const reader = createGitHubDependencyAlertsReader({ readOrigin: async () => remote, run });
    await expect(
      reader.read("/approved", new AbortController().signal, () => true),
    ).rejects.toThrow("DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY");
    expect(run).not.toHaveBeenCalled();
  });
  it("reports missing CLI without starting authentication", async () => {
    const run = vi.fn();
    const reader = createGitHubDependencyAlertsReader({
      readOrigin: async () => origin,
      resolveCli: async () => null,
      run,
    });
    await expect(
      reader.read("/approved", new AbortController().signal, () => true),
    ).rejects.toThrow("DEPENDENCY_ALERTS_CLI_MISSING");
    expect(run).not.toHaveBeenCalled();
  });
  it("denies revoked authority before API launch and after response", async () => {
    let current = true;
    const run = vi.fn(async () => {
      current = false;
      return "[]";
    });
    const reader = createGitHubDependencyAlertsReader({
      readOrigin: async () => origin,
      resolveCli: async () => "gh",
      run,
    });
    await expect(
      reader.read("/approved", new AbortController().signal, () => current),
    ).rejects.toThrow("DEPENDENCY_ALERTS_DENIED");
    expect(run).toHaveBeenCalledTimes(1);
    current = false;
    run.mockClear();
    await expect(
      reader.read("/approved", new AbortController().signal, () => current),
    ).rejects.toThrow("DEPENDENCY_ALERTS_DENIED");
    expect(run).not.toHaveBeenCalled();
  });
  it("refuses a repository relabelled while fetching", async () => {
    const readOrigin = vi
      .fn()
      .mockResolvedValueOnce(origin)
      .mockResolvedValueOnce("https://github.com/owner/other");
    const reader = createGitHubDependencyAlertsReader({
      readOrigin,
      resolveCli: async () => "gh",
      run: async () => "[]",
    });
    await expect(
      reader.read("/approved", new AbortController().signal, () => true),
    ).rejects.toThrow("DEPENDENCY_ALERTS_SCOPE_CHANGED");
  });
  it.each([
    ["HTTP 401 secret-token", "SIGN_IN_REQUIRED"],
    ["HTTP 403 secret-token", "ACCESS_UNAVAILABLE"],
    ["HTTP 404 /private/path", "ACCESS_UNAVAILABLE"],
    ["other secret-token", "UNAVAILABLE"],
  ])("redacts CLI failure %s", async (stderr, code) => {
    const reader = createGitHubDependencyAlertsReader({
      readOrigin: async () => origin,
      resolveCli: async () => "gh",
      run: async () => {
        throw Object.assign(new Error("sensitive"), { stderr });
      },
    });
    await expect(
      reader.read("/approved", new AbortController().signal, () => true),
    ).rejects.toThrow(`DEPENDENCY_ALERTS_${code}`);
  });
});
