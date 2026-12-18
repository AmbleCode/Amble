import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, lstatSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import {
  ensurePrivateFile,
  restrictFileToCurrentUserWindows,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";

interface LinkRecord {
  accessToken: string;
  redemptionHash: string | null;
  // Missing on pre-fix records: keep existing access, but refuse undated invitations.
  redemptionExpiresAt?: number | null;
  expiresAt: number | null;
  publicBaseUrl: string;
  // Stored on enable so a grant can be copied after its service stops and no route remains.
  publicUrl?: string | null;
}
export interface PublicLinkGrant {
  workspaceId: string;
  scriptName: string;
  enabled: boolean;
  expiresAt: number | null;
  publicUrl: string | null;
}
interface LinkFile {
  version: 1;
  migrationRecorded: boolean;
  previouslyPublic: string[];
  links: Record<string, LinkRecord>;
}
export interface PublicLinkAccess {
  enabled(workspaceId: string, scriptName: string): boolean;
  authorize(workspaceId: string, scriptName: string, token: string): boolean;
  redeem(workspaceId: string, scriptName: string, token: string): string | null;
  onRevoke(listener: (workspaceId: string, scriptName: string) => void): void;
  observeLegacyService(workspaceId: string, scriptName: string): void;
}
function nullPrototypeLinks(entries?: Iterable<[string, LinkRecord]>): Record<string, LinkRecord> {
  const links = Object.create(null) as Record<string, LinkRecord>;
  if (entries) {
    for (const [recordKey, record] of entries) links[recordKey] = record;
  }
  return links;
}
const fresh = (): LinkFile => ({
  version: 1,
  migrationRecorded: false,
  previouslyPublic: [],
  links: nullPrototypeLinks(),
});
const key = (workspaceId: string, scriptName: string) => JSON.stringify([workspaceId, scriptName]);
const secret = () => randomBytes(32).toString("base64url");
const INVITATION_TTL_MS = 5 * 60_000;
/** Bound the legacy inventory so a never-opened panel cannot grow the grant file to its 1 MiB cap. */
const MIGRATION_NOTICE_LIMIT = 512;
const digest = (value: string) => createHash("sha256").update(value).digest();
function equal(left: string, right: string): boolean {
  const a = digest(left);
  const b = digest(right);
  return timingSafeEqual(a, b);
}

export class PublicLinkStore implements PublicLinkAccess {
  private readonly file: string;
  private readonly state: LinkFile;
  recoveredCorrupt = false;
  private readonly revokeListeners = new Set<(workspaceId: string, scriptName: string) => void>();
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Inventory entries in memory that no save has written yet.
  private inventoryUnsaved = false;
  private inventorySave: ReturnType<typeof setImmediate> | null = null;
  constructor(
    home: string,
    private readonly publicBaseUrl: string | null,
    options: { recoverCorrupt?: boolean } = {},
  ) {
    this.file = path.join(home, "public-service-links.json");
    if (existsSync(this.file)) {
      try {
        const stat = lstatSync(this.file);
        if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error("PUBLIC_LINK_STORE_INVALID");
        ensurePrivateFile(this.file);
        const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
        if (!validLinkFile(parsed)) throw new Error("PUBLIC_LINK_STORE_INVALID");
        this.state = {
          ...parsed,
          links: nullPrototypeLinks(Object.entries(parsed.links)),
        };
      } catch {
        // A host that cannot read its grant file must still start; keep the damaged file for
        // support and begin with no public access. The owner re-creates any link explicitly.
        if (!options.recoverCorrupt) throw new Error("PUBLIC_LINK_STORE_INVALID");
        const corrupt = `${this.file}.corrupt-${Date.now()}`;
        try {
          renameSync(this.file, corrupt);
          if (process.platform === "win32") restrictFileToCurrentUserWindows(corrupt);
        } catch {
          // Even if the damaged file cannot be moved or restricted, start with no grants and no
          // public access.
        }
        this.state = fresh();
        this.recoveredCorrupt = true;
      }
    } else {
      this.state = fresh();
    }
    for (const [recordKey, record] of Object.entries(this.state.links))
      this.scheduleExpiry(recordKey, record);
  }
  private save(): void {
    writePrivateFileAtomicSync(this.file, JSON.stringify(this.state) + "\n", {
      ownerOnlyAcl: true,
    });
    // The whole state was written, so any waiting inventory entries went with it.
    this.inventoryUnsaved = false;
    if (this.inventorySave) clearImmediate(this.inventorySave);
    this.inventorySave = null;
  }
  // A failure keeps the entries unsaved, so the next save or dispose tries them again.
  private flushInventory(): void {
    this.inventorySave = null;
    if (!this.inventoryUnsaved) return;
    try {
      this.save();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? (error as Error).name;
      console.warn(`Could not save the public-link inventory (${code}).`);
    }
  }
  private scheduleExpiry(recordKey: string, record: LinkRecord): void {
    const previous = this.expiryTimers.get(recordKey);
    if (previous) clearTimeout(previous);
    this.expiryTimers.delete(recordKey);
    if (record.expiresAt === null) return;
    const remaining = record.expiresAt - Date.now();
    if (remaining <= 0) {
      this.expire(recordKey, record);
      return;
    }
    const timer = setTimeout(
      () => {
        if (remaining > 2_147_483_647) this.scheduleExpiry(recordKey, record);
        else this.expire(recordKey, record);
      },
      Math.min(remaining, 2_147_483_647),
    );
    timer.unref?.();
    this.expiryTimers.set(recordKey, timer);
  }
  private expire(recordKey: string, record: LinkRecord): void {
    if (this.state.links[recordKey] !== record) return;
    const [workspaceId, scriptName] = JSON.parse(recordKey) as [string, string];
    this.revoke(workspaceId, scriptName);
  }
  dispose(): void {
    if (this.inventorySave) clearImmediate(this.inventorySave);
    this.flushInventory();
    for (const timer of this.expiryTimers.values()) clearTimeout(timer);
    this.expiryTimers.clear();
    this.revokeListeners.clear();
  }
  private record(workspaceId: string, scriptName: string): LinkRecord | null {
    const record = this.state.links[key(workspaceId, scriptName)];
    return record &&
      record.publicBaseUrl === this.publicBaseUrl &&
      (record.expiresAt === null || record.expiresAt > Date.now())
      ? record
      : null;
  }
  enabled(workspaceId: string, scriptName: string): boolean {
    return this.record(workspaceId, scriptName) !== null;
  }
  authorize(workspaceId: string, scriptName: string, token: string): boolean {
    const record = this.record(workspaceId, scriptName);
    return Boolean(record && token.length <= 256 && equal(record.accessToken, token));
  }
  redeem(workspaceId: string, scriptName: string, token: string): string | null {
    const record = this.record(workspaceId, scriptName);
    if (
      !record?.redemptionHash ||
      !record.redemptionExpiresAt ||
      record.redemptionExpiresAt <= Date.now() ||
      token.length > 256 ||
      !equal(record.redemptionHash, digest(token).toString("hex"))
    )
      return null;
    record.redemptionHash = null;
    record.redemptionExpiresAt = null;
    this.save();
    return record.accessToken;
  }
  onRevoke(listener: (workspaceId: string, scriptName: string) => void): void {
    this.revokeListeners.add(listener);
  }
  migrationNotice(): string[] {
    return [...this.state.previouslyPublic];
  }
  migrationPending(): boolean {
    return Boolean(this.publicBaseUrl && !this.state.migrationRecorded);
  }
  // COMPAT(publicLinksMigration): added in v0.1.4, remove after 2027-03-25
  // once supported homes have recorded the one-time inventory.
  // Record services encountered on the first upgraded run; none are automatically re-enabled.
  // Services register in bursts, so the entries from one event-loop turn share one save. Grants
  // never wait: every change to one saves at once.
  observeLegacyService(workspaceId: string, scriptName: string): void {
    if (!this.publicBaseUrl || this.state.migrationRecorded) return;
    if (this.state.previouslyPublic.length >= MIGRATION_NOTICE_LIMIT) return;
    const label = key(workspaceId, scriptName);
    if (!this.state.previouslyPublic.includes(label)) {
      this.state.previouslyPublic.push(label);
      this.inventoryUnsaved = true;
      this.inventorySave ??= setImmediate(() => this.flushInventory());
    }
  }
  finishMigration(): void {
    if (!this.state.migrationRecorded) {
      this.state.migrationRecorded = true;
      this.save();
    }
  }
  stateFor(
    workspaceId: string,
    scriptName: string,
  ): { enabled: boolean; expiresAt: number | null } {
    const record = this.record(workspaceId, scriptName);
    return { enabled: Boolean(record), expiresAt: record?.expiresAt ?? null };
  }
  /** Every stored grant, including one whose service is stopped or whose base URL changed. */
  grants(): PublicLinkGrant[] {
    return Object.entries(this.state.links).map(([recordKey, record]) => {
      const [workspaceId, scriptName] = JSON.parse(recordKey) as [string, string];
      const live = this.record(workspaceId, scriptName);
      return {
        workspaceId,
        scriptName,
        enabled: live !== null,
        expiresAt: record.expiresAt,
        publicUrl: record.publicUrl ?? null,
      };
    });
  }
  /** True for any stored grant, even an expired one or one from a previous base URL. */
  hasGrant(workspaceId: string, scriptName: string): boolean {
    return this.state.links[key(workspaceId, scriptName)] !== undefined;
  }
  /** The public alias captured when the grant was created, for a stopped service. */
  publicUrlFor(workspaceId: string, scriptName: string): string | null {
    return this.state.links[key(workspaceId, scriptName)]?.publicUrl ?? null;
  }
  enable(
    workspaceId: string,
    scriptName: string,
    expiresAt: number | null = null,
    publicUrl: string | null = null,
  ): { accessToken: string; redemptionToken: string } {
    if (!this.publicBaseUrl) throw new Error("PUBLIC_LINK_BASE_UNAVAILABLE");
    if (new URL(this.publicBaseUrl).protocol !== "https:")
      throw new Error("PUBLIC_LINK_HTTPS_REQUIRED");
    const accessToken = secret();
    const redemptionToken = secret();
    this.state.links[key(workspaceId, scriptName)] = {
      accessToken,
      redemptionHash: digest(redemptionToken).toString("hex"),
      redemptionExpiresAt: Date.now() + INVITATION_TTL_MS,
      expiresAt,
      publicBaseUrl: this.publicBaseUrl,
      publicUrl,
    };
    this.save();
    this.scheduleExpiry(
      key(workspaceId, scriptName),
      this.state.links[key(workspaceId, scriptName)]!,
    );
    for (const listener of this.revokeListeners) listener(workspaceId, scriptName);
    return { accessToken, redemptionToken };
  }
  invite(workspaceId: string, scriptName: string): string {
    const record = this.record(workspaceId, scriptName);
    if (!record) throw new Error("PUBLIC_LINK_DISABLED");
    const token = secret();
    record.redemptionHash = digest(token).toString("hex");
    record.redemptionExpiresAt = Date.now() + INVITATION_TTL_MS;
    this.save();
    return token;
  }
  revoke(workspaceId: string, scriptName: string): void {
    const timer = this.expiryTimers.get(key(workspaceId, scriptName));
    if (timer) clearTimeout(timer);
    this.expiryTimers.delete(key(workspaceId, scriptName));
    delete this.state.links[key(workspaceId, scriptName)];
    this.save();
    for (const listener of this.revokeListeners) listener(workspaceId, scriptName);
  }
}

function validLinkFile(value: unknown): value is LinkFile {
  if (!value || typeof value !== "object") return false;
  const file = value as Partial<LinkFile>;
  if (
    file.version !== 1 ||
    typeof file.migrationRecorded !== "boolean" ||
    !Array.isArray(file.previouslyPublic) ||
    !file.previouslyPublic.every((item) => typeof item === "string") ||
    !file.links ||
    typeof file.links !== "object" ||
    Array.isArray(file.links)
  )
    return false;
  return Object.values(file.links).every((record) =>
    Boolean(
      record &&
      typeof record.accessToken === "string" &&
      (record.redemptionHash === null || typeof record.redemptionHash === "string") &&
      (record.redemptionExpiresAt === undefined ||
        record.redemptionExpiresAt === null ||
        (typeof record.redemptionExpiresAt === "number" &&
          Number.isSafeInteger(record.redemptionExpiresAt) &&
          record.redemptionExpiresAt > 0)) &&
      (record.expiresAt === null || typeof record.expiresAt === "number") &&
      (record.publicUrl === undefined ||
        record.publicUrl === null ||
        typeof record.publicUrl === "string") &&
      typeof record.publicBaseUrl === "string",
    ),
  );
}
