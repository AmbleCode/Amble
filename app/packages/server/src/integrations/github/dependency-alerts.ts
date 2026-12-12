import { z } from "zod";
import { DEPENDENCY_ALERTS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { parseGitHubRemoteUrl } from "@getpaseo/protocol/git-remote";
import {
  DependencyAlertsSnapshotSchema,
  type DependencyAlertsSnapshot,
} from "@getpaseo/protocol/dependency-alerts";
import { createCachedCliPathResolver } from "../../services/forge-cli-command.js";
import { findExecutable } from "../../executable-resolution/executable-resolution.js";
import { runGitCommand } from "../../utils/run-git-command.js";
import { execCommand } from "../../utils/spawn.js";
import type { DependencyAlertsReader } from "../../features/diagnostics/dependency-alerts/index.js";

const remoteAlert = z.object({
  number: z.number().int().positive(),
  state: z.enum(["open", "fixed", "dismissed", "auto_dismissed"]),
  updated_at: z.string().datetime({ offset: true }),
  dependency: z.object({
    package: z.object({ name: z.string().min(1).max(256), ecosystem: z.string().min(1).max(80) }),
    manifest_path: z.string().max(512),
    scope: z.enum(["runtime", "development"]).nullish(),
  }),
  security_advisory: z.object({
    ghsa_id: z
      .string()
      .regex(/^GHSA-[a-z0-9-]+$/)
      .max(40),
    summary: z.string().max(1000),
    severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  }),
  security_vulnerability: z.object({
    vulnerable_version_range: z.string().max(512),
    first_patched_version: z.object({ identifier: z.string().max(256) }).nullable(),
  }),
});
const payloadSchema = z.array(remoteAlert).max(51);
const severityOrder = { critical: 0, high: 1, medium: 2, low: 3, unknown: 4 };
export function parseDependencyAlerts(text: string, repository: string, fetchedAt: string) {
  if (Buffer.byteLength(text, "utf8") > 1024 * 1024)
    throw new Error("DEPENDENCY_ALERTS_INVALID_RESPONSE");
  let payload: z.infer<typeof payloadSchema>;
  try {
    payload = payloadSchema.parse(JSON.parse(text));
  } catch {
    throw new Error("DEPENDENCY_ALERTS_INVALID_RESPONSE");
  }
  const alerts = payload.slice(0, 50).map((alert) => ({
    number: alert.number,
    state: alert.state,
    severity: alert.security_advisory.severity ?? ("unknown" as const),
    package: alert.dependency.package.name,
    ecosystem: alert.dependency.package.ecosystem,
    manifest: alert.dependency.manifest_path,
    scope: alert.dependency.scope ?? ("unknown" as const),
    summary: alert.security_advisory.summary,
    advisory: alert.security_advisory.ghsa_id,
    vulnerableRange: alert.security_vulnerability.vulnerable_version_range,
    patchedVersion: alert.security_vulnerability.first_patched_version?.identifier ?? null,
    updatedAt: alert.updated_at,
  }));
  alerts.sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity] || a.number - b.number,
  );
  const parsed = DependencyAlertsSnapshotSchema.safeParse({
    repository,
    fetchedAt,
    limited: payload.length > 50,
    alerts,
  });
  if (!parsed.success || new Set(alerts.map((alert) => alert.number)).size !== alerts.length)
    throw new Error("DEPENDENCY_ALERTS_INVALID_RESPONSE");
  return parsed.data;
}

interface Ports {
  resolveCli(): Promise<string | null>;
  readOrigin(cwd: string, signal: AbortSignal, current: () => boolean): Promise<string>;
  run(
    binary: string,
    args: string[],
    options: {
      cwd: string;
      signal: AbortSignal;
    },
  ): Promise<string>;
  now(): string;
}
const defaults: Ports = {
  resolveCli: createCachedCliPathResolver(() => findExecutable("gh")),
  async readOrigin(cwd, signal, current) {
    const result = await runGitCommand(["config", "--get", "remote.origin.url"], {
      cwd,
      signal,
      timeout: 5000,
      maxOutputBytes: 4096,
      // Exit 1 means no origin is set; the empty result is reported as an unsupported repository.
      acceptExitCodes: [0, 1],
      envOverlay: { GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
      beforeSpawn() {
        if (!current()) throw new Error("DEPENDENCY_ALERTS_DENIED");
      },
    });
    if (result.truncated) throw new Error("DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY");
    return result.stdout.trim();
  },
  async run(binary, args, options) {
    const result = await execCommand(binary, args, {
      ...options,
      shell: false,
      // Shorter than the app's request timeout, so a stalled call still reports why.
      timeout: 20000,
      maxBuffer: 1024 * 1024,
      envOverlay: {
        GH_HOST: "github.com",
        GH_PROMPT_DISABLED: "1",
        GH_PAGER: "cat",
        GIT_TERMINAL_PROMPT: "0",
      },
    });
    return result.stdout;
  },
  now: () => new Date().toISOString(),
};
type FailureReason = keyof typeof DEPENDENCY_ALERTS_DIAGNOSTIC_CODES;
const failure = (reason: FailureReason) => new Error(DEPENDENCY_ALERTS_DIAGNOSTIC_CODES[reason]);
// First match wins. GitHub's own message comes before the status codes it is sent with.
const stderrFailures: [RegExp, FailureReason][] = [
  [/HTTP 401|bad credentials|not logged in|gh auth login/i, "SIGN_IN_REQUIRED"],
  [/alerts are disabled/i, "DISABLED"],
  [/not available for archived/i, "ARCHIVED"],
  [/rate limit/i, "RATE_LIMITED"],
  [
    /error connecting|could not resolve|dial tcp|no such host|connection (refused|reset)|i\/o timeout|TLS handshake|network is unreachable|HTTP 5\d\d/i,
    "NETWORK",
  ],
  [/HTTP 40[34]/i, "ACCESS_UNAVAILABLE"],
];
/** CLI diagnostics can contain authentication material; retain only the public classification. */
function publicGitHubFailure(error: unknown) {
  const { stderr, code, killed } = (error ?? {}) as {
    stderr?: string;
    code?: unknown;
    killed?: boolean;
  };
  if (code === "ENOENT" && stderr !== undefined) return failure("CLI_MISSING");
  if (code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return failure("INVALID_RESPONSE");
  if (killed) return failure("NETWORK");
  const match = stderrFailures.find(([pattern]) => pattern.test(stderr ?? ""));
  return failure(match?.[1] ?? "UNAVAILABLE");
}
/**
 * A classic token reports its scopes on every reply. gh also prints a "needs scope" hint when the
 * token already has enough, so the reported scopes decide, not the hint.
 */
async function lacksAlertScope(
  ports: Ports,
  cli: string,
  options: { cwd: string; signal: AbortSignal },
) {
  try {
    const reply = await ports.run(
      cli,
      ["api", "--hostname", "github.com", "--method", "GET", "--include", "rate_limit"],
      options,
    );
    const scopes = /^x-oauth-scopes:(.*)$/im.exec(reply)?.[1];
    if (scopes === undefined) return false;
    const held = scopes.split(",").map((scope) => scope.trim());
    return !held.some((scope) => ["repo", "public_repo", "security_events"].includes(scope));
  } catch {
    return false;
  }
}
/** Uses the existing host CLI sign-in; never reads, copies or stores credentials. */
export function createGitHubDependencyAlertsReader(
  overrides: Partial<Ports> = {},
): DependencyAlertsReader {
  const ports = { ...defaults, ...overrides };
  return {
    async read(cwd, signal, current): Promise<DependencyAlertsSnapshot> {
      const check = () => {
        if (signal.aborted || !current()) throw new Error("DEPENDENCY_ALERTS_DENIED");
      };
      try {
        check();
        const origin = await ports.readOrigin(cwd, signal, current);
        check();
        const identity = parseGitHubRemoteUrl(origin);
        if (
          !identity ||
          !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(identity.repo) ||
          [identity.owner, identity.name].some((part) => part === "." || part === "..")
        )
          throw new Error("DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY");
        const cli = await ports.resolveCli();
        check();
        if (!cli) throw new Error("DEPENDENCY_ALERTS_CLI_MISSING");
        const apiRead = ports.run(
          cli,
          [
            "api",
            "--hostname",
            "github.com",
            "--method",
            "GET",
            `repos/${identity.repo}/dependabot/alerts?state=open&per_page=51&sort=updated&direction=desc`,
            "--header",
            "Accept: application/vnd.github+json",
            "--header",
            "X-GitHub-Api-Version: 2022-11-28",
          ],
          { cwd, signal },
        );
        const raw = await apiRead.catch(async (error: unknown) => {
          check();
          const reason = publicGitHubFailure(error);
          if (
            reason.message === DEPENDENCY_ALERTS_DIAGNOSTIC_CODES.ACCESS_UNAVAILABLE &&
            (await lacksAlertScope(ports, cli, { cwd, signal }))
          )
            throw failure("SCOPE_MISSING");
          throw reason;
        });
        check();
        // A changed remote cannot relabel an old repository's findings as current.
        const finalOrigin = await ports.readOrigin(cwd, signal, current);
        check();
        if (finalOrigin !== origin) throw new Error("DEPENDENCY_ALERTS_SCOPE_CHANGED");
        return parseDependencyAlerts(raw, identity.repo, ports.now());
      } catch (error) {
        check();
        if (error instanceof Error && /^DEPENDENCY_ALERTS_[A-Z_]+$/.test(error.message))
          throw error;
        throw publicGitHubFailure(error);
      }
    },
  };
}
