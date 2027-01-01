import { readFile } from "node:fs/promises";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

/** What the host keeps per registry server name. Never leaves the host or enters a prompt. */
export interface McpOauthRecord {
  serverUrl: string;
  /** Set when the owner approved signing in to a private or http server address. */
  ownerOrigin?: string;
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

/** Host-private JSON file, readable only by its owner, atomic replace. Malformed bytes are never reset. */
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
    try {
      // Owner-only on Windows too, where the file mode alone does nothing.
      writePrivateFileAtomicSync(this.file, JSON.stringify(all), { ownerOnlyAcl: true });
    } catch {
      throw new McpOauthStoreError();
    }
  }
}
