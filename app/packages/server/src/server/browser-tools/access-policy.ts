import { appendFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

/**
 * Which agents may use the `browser_*` tools.
 *
 * "all" keeps the behaviour from before this policy existed: every agent may use the tools while the
 * owner's browser tools switch is on. "listed" allows only the agents and workspaces the owner named.
 * An agent cannot widen its own access, and an agent another agent creates is a different agent: it
 * has no access unless it, or its workspace, is listed.
 *
 * The policy is stored beside the daemon's data, not in the client-mutable config, so a paired client
 * cannot change it through a config patch; only the host owner's route does. Every refusal and every
 * change is written to a redacted audit file: ids and command names, never URLs or page content.
 */

const GrantSchema = z.object({
  kind: z.enum(["agent", "workspace"]),
  id: z.string().trim().min(1).max(256),
});
export type BrowserAccessGrant = z.infer<typeof GrantSchema>;

const PolicySchema = z.object({
  mode: z.enum(["all", "listed"]),
  grants: z.array(GrantSchema).max(200),
});
export type BrowserAccessPolicy = z.infer<typeof PolicySchema>;

export const DEFAULT_BROWSER_ACCESS_POLICY: BrowserAccessPolicy = { mode: "all", grants: [] };
/** What an unreadable policy file means: nobody, until the owner fixes it. */
const FAIL_CLOSED_POLICY: BrowserAccessPolicy = { mode: "listed", grants: [] };

export interface BrowserAccessCaller {
  agentId?: string;
  workspaceId?: string;
}

export type BrowserAccessDecision = { allowed: true } | { allowed: false; message: string };

export function decideBrowserAccess(
  policy: BrowserAccessPolicy,
  caller: BrowserAccessCaller,
): BrowserAccessDecision {
  if (policy.mode === "all") return { allowed: true };
  const granted = policy.grants.some(
    (grant) =>
      (grant.kind === "agent" && grant.id === caller.agentId) ||
      (grant.kind === "workspace" && grant.id === caller.workspaceId),
  );
  if (granted) return { allowed: true };
  return {
    allowed: false,
    message:
      "The owner has not given this agent access to the Amble browser. Ask the owner to allow it in Settings, then try again.",
  };
}

export type BrowserAccessAuditEvent =
  | { event: "denied"; agentId?: string; workspaceId?: string; command: string }
  | { event: "policy-changed"; mode: BrowserAccessPolicy["mode"]; grants: number }
  | { event: "policy-unreadable" };

const MAX_AUDIT_BYTES = 1_000_000;
/** One refusal line per caller and command per interval, so a retry loop cannot flood the file. */
const DENIAL_AUDIT_INTERVAL_MS = 60_000;

export class BrowserAccessStore {
  private policy: BrowserAccessPolicy = DEFAULT_BROWSER_ACCESS_POLICY;
  private lastDenial = new Map<string, number>();
  private writing: Promise<unknown> = Promise.resolve();

  public constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
  ) {}

  private get policyPath(): string {
    return path.join(this.directory, "browser-access.json");
  }

  private get auditPath(): string {
    return path.join(this.directory, "browser-access-audit.jsonl");
  }

  public async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.policyPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.policy = DEFAULT_BROWSER_ACCESS_POLICY;
        return;
      }
      this.policy = FAIL_CLOSED_POLICY;
      await this.audit({ event: "policy-unreadable" });
      return;
    }
    const parsed = PolicySchema.safeParse(safeJson(raw));
    if (parsed.success) {
      this.policy = parsed.data;
      return;
    }
    this.policy = FAIL_CLOSED_POLICY;
    await this.audit({ event: "policy-unreadable" });
  }

  public get(): BrowserAccessPolicy {
    return { mode: this.policy.mode, grants: this.policy.grants.map((grant) => ({ ...grant })) };
  }

  public decide(caller: BrowserAccessCaller, command: string): BrowserAccessDecision {
    const decision = decideBrowserAccess(this.policy, caller);
    if (!decision.allowed) this.auditDenial(caller, command);
    return decision;
  }

  public async set(next: BrowserAccessPolicy): Promise<BrowserAccessPolicy> {
    const policy = PolicySchema.parse({
      mode: next.mode,
      grants: dedupe(next.grants),
    });
    await mkdir(this.directory, { recursive: true });
    const temporary = `${this.policyPath}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(policy), { mode: 0o600 });
    await rename(temporary, this.policyPath);
    this.policy = policy;
    await this.audit({ event: "policy-changed", mode: policy.mode, grants: policy.grants.length });
    return this.get();
  }

  private auditDenial(caller: BrowserAccessCaller, command: string): void {
    const key = `${caller.agentId ?? ""}|${caller.workspaceId ?? ""}|${command}`;
    const at = this.now();
    const last = this.lastDenial.get(key);
    if (last !== undefined && at - last < DENIAL_AUDIT_INTERVAL_MS) return;
    if (this.lastDenial.size > 1_000) this.lastDenial.clear();
    this.lastDenial.set(key, at);
    void this.audit({
      event: "denied",
      ...(caller.agentId ? { agentId: caller.agentId } : {}),
      ...(caller.workspaceId ? { workspaceId: caller.workspaceId } : {}),
      command,
    });
  }

  private audit(entry: BrowserAccessAuditEvent): Promise<unknown> {
    const line = `${JSON.stringify({ at: new Date(this.now()).toISOString(), ...entry })}\n`;
    const write = this.writing.then(() => this.appendAudit(line));
    this.writing = write;
    return write;
  }

  private async appendAudit(line: string): Promise<void> {
    try {
      await mkdir(this.directory, { recursive: true });
      const size = await currentSize(this.auditPath);
      if (size > MAX_AUDIT_BYTES) await rename(this.auditPath, `${this.auditPath}.1`);
      await appendFile(this.auditPath, line, { mode: 0o600 });
    } catch {
      // The audit file is best effort; a full disk must not turn into an open browser.
    }
  }

  /** Resolves once queued audit lines are on disk. */
  public flush(): Promise<unknown> {
    return this.writing;
  }
}

async function currentSize(file: string): Promise<number> {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

function dedupe(grants: BrowserAccessGrant[]): BrowserAccessGrant[] {
  const seen = new Set<string>();
  const unique: BrowserAccessGrant[] = [];
  for (const grant of grants) {
    const key = `${grant.kind}:${grant.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ kind: grant.kind, id: grant.id });
  }
  return unique;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
