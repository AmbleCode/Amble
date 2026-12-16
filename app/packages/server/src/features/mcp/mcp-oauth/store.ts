import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** What the host keeps per registry server name. Never leaves the host or enters a prompt. */
export interface McpOauthRecord {
  serverUrl: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret?: string;
  /** Set for a device-flow sign-in, which renews without a secret or a resource parameter. */
  grant?: "device";
  /** Absent means the secret goes in the token form. */
  tokenAuthMethod?: "client_secret_basic";
  scope?: string;
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms; absent when the server did not say. */
  expiresAt?: number;
}

export class McpOauthStoreError extends Error {
  readonly code = "MCP_OAUTH_STORE_UNAVAILABLE";
  constructor() {
    super("MCP_OAUTH_STORE_UNAVAILABLE");
  }
}

/** Host-private JSON file, mode 0600, atomic replace. Malformed bytes are never reset. */
export class McpOauthStore {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly file: string) {}

  private async readAll(): Promise<Record<string, McpOauthRecord>> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw new McpOauthStoreError();
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new McpOauthStoreError();
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new McpOauthStoreError();
    return parsed as Record<string, McpOauthRecord>;
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }

  get(name: string): Promise<McpOauthRecord | null> {
    return this.serial(async () => (await this.readAll())[name] ?? null);
  }

  /** Names with a stored record, for reconciling against the saved registry. */
  names(): Promise<string[]> {
    return this.serial(async () => Object.keys(await this.readAll()));
  }

  set(name: string, record: McpOauthRecord): Promise<void> {
    return this.serial(async () => {
      const all = await this.readAll();
      all[name] = record;
      await this.write(all);
    });
  }

  delete(name: string): Promise<void> {
    return this.serial(async () => {
      const all = await this.readAll();
      if (!(name in all)) return;
      delete all[name];
      await this.write(all);
    });
  }

  private async write(all: Record<string, McpOauthRecord>): Promise<void> {
    const temp = `${this.file}.${randomUUID()}.tmp`;
    try {
      await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
      await writeFile(temp, JSON.stringify(all), { mode: 0o600 });
      await rename(temp, this.file);
    } catch {
      await rm(temp, { force: true }).catch(() => undefined);
      throw new McpOauthStoreError();
    }
  }
}
