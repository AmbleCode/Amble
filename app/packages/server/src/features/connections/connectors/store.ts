import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ConnectorAccountState, ConnectorAuthKind } from "@getpaseo/protocol/connectors";

/**
 * Host-private record for one connected app (ADR-0161). An API key or bearer token lives here
 * for key-auth connectors; OAuth access and refresh tokens stay in `mcp-oauth/tokens.json`.
 * Nothing in this file is ever returned over the wire, logged or put in a prompt.
 */
export interface ConnectorAccountRecord {
  connectorId: string;
  authKind: ConnectorAuthKind;
  state: ConnectorAccountState;
  connectedAt: number;
  lastTestedAt?: number;
  verified: boolean;
  /** Registry name this feature created, when it created one. */
  managedServerName?: string;
  /** Present only for api-key and bearer-token accounts. */
  key?: string;
  /**
   * The OAuth client ID typed for an OAuth account, kept so a retry needs no retyping. It is not a
   * secret. A client secret is never written here; it stays with the OAuth service. Cleared on
   * disconnect, cancel and remove.
   */
  clientId?: string;
  /** The fixed loopback port the last sign-in asked for. */
  callbackPort?: number;
}

export class ConnectorStoreError extends Error {
  readonly code = "CONNECTOR_STORE_UNAVAILABLE";
  constructor() {
    super("CONNECTOR_STORE_UNAVAILABLE");
  }
}

/** Host-private JSON file, mode 0600, atomic replace. Malformed bytes are never reset. */
export class ConnectorAccountStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly file: string) {}

  private async readAll(): Promise<Record<string, ConnectorAccountRecord>> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw new ConnectorStoreError();
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ConnectorStoreError();
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new ConnectorStoreError();
    return parsed as Record<string, ConnectorAccountRecord>;
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }

  all(): Promise<Record<string, ConnectorAccountRecord>> {
    return this.serial(() => this.readAll());
  }

  get(connectorId: string): Promise<ConnectorAccountRecord | null> {
    return this.serial(async () => (await this.readAll())[connectorId] ?? null);
  }

  set(record: ConnectorAccountRecord): Promise<void> {
    return this.serial(async () => {
      const all = await this.readAll();
      all[record.connectorId] = record;
      await this.write(all);
    });
  }

  delete(connectorId: string): Promise<void> {
    return this.serial(async () => {
      const all = await this.readAll();
      if (!(connectorId in all)) return;
      delete all[connectorId];
      await this.write(all);
    });
  }

  private async write(all: Record<string, ConnectorAccountRecord>): Promise<void> {
    const temp = `${this.file}.${randomUUID()}.tmp`;
    try {
      await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
      await writeFile(temp, JSON.stringify(all), { mode: 0o600 });
      await rename(temp, this.file);
    } catch {
      await rm(temp, { force: true }).catch(() => undefined);
      throw new ConnectorStoreError();
    }
  }
}
