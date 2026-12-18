// Host-side password manager bridge (1Password `op`, Bitwarden `bw`).
//
// Authority: desktop main only. Nothing here is exposed through the daemon protocol,
// MCP tools or agent context. The master password is used once to obtain a session
// token and is never stored. Only the token is kept, in memory, with an expiry.
// Credentials found for a URL are handed to a host-side `fill` callback and are never
// part of any return value, so an agent cannot read them.

export type PasswordManagerId = "1password" | "bitwarden";

export interface ExecOptions {
  env?: Record<string, string>;
  stdin?: string;
  timeoutMs: number;
}
export interface ExecResult {
  stdout: string;
  exitCode: number;
}
/**
 * Must spawn without a shell. A missing binary rejects with `code: "ENOENT"`; any other
 * rejection (such as a timeout) means the tool is there but did not answer.
 */
export type Exec = (file: string, args: string[], options: ExecOptions) => Promise<ExecResult>;

export interface PasswordManagerStatus {
  id: PasswordManagerId;
  detected: boolean;
  unlocked: boolean;
  version?: string;
  /** Installed, but the version check timed out or failed. */
  notAnswering?: boolean;
  /** The tool is installed but nobody is signed in to it, so it cannot be unlocked. */
  signedOut?: boolean;
}

export interface LoginCredentials {
  username: string;
  password: string;
}

export type PasswordManagerErrorCode =
  | "PASSWORD_MANAGER_UNKNOWN"
  | "PASSWORD_MANAGER_NOT_DETECTED"
  | "PASSWORD_MANAGER_LOCKED"
  | "PASSWORD_MANAGER_SIGNED_OUT"
  | "PASSWORD_MANAGER_UNLOCK_FAILED"
  | "PASSWORD_MANAGER_URL_INVALID"
  | "PASSWORD_MANAGER_NO_LOGIN"
  | "PASSWORD_MANAGER_LOOKUP_FAILED";

export class PasswordManagerError extends Error {
  constructor(
    public readonly code: PasswordManagerErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const BINARY: Record<PasswordManagerId, string> = { "1password": "op", bitwarden: "bw" };
const IDS = Object.keys(BINARY) as PasswordManagerId[];
const DEFAULT_SESSION_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 15_000;
// `bw` installed through npm starts a whole Node program: 4.5s was measured cold on Windows.
// Settings waits for this, and unlock plus this must stay inside the client's 60s limit.
const DETECT_TIMEOUT_MS = 12_000;
const DETECTION_TTL_MS = 10 * 60 * 1000;

type Detection =
  | { state: "found"; version: string }
  | { state: "not_answering" }
  | { state: "missing" };

export interface PasswordManagerServiceOptions {
  exec: Exec;
  now?: () => number;
  sessionMs?: number;
}

function fail(code: PasswordManagerErrorCode, message: string): never {
  throw new PasswordManagerError(code, message);
}

function parseHttpUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail("PASSWORD_MANAGER_URL_INVALID", "Enter a valid web address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return fail("PASSWORD_MANAGER_URL_INVALID", "Only http(s) addresses can use a saved login.");
  }
  return url;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return fail("PASSWORD_MANAGER_LOOKUP_FAILED", "The password manager returned unreadable data.");
  }
}

/** Exact-origin matching: a saved login fills only on the origins saved on the item. */
function originOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export class PasswordManagerService {
  private readonly sessions = new Map<PasswordManagerId, { token: string; expiresAt: number }>();
  /** Only successful checks are remembered, so a new install shows up at once. */
  private readonly found = new Map<PasswordManagerId, { version: string; expiresAt: number }>();
  private readonly checks = new Map<PasswordManagerId, Promise<Detection>>();
  private readonly now: () => number;
  private readonly sessionMs: number;

  constructor(private readonly options: PasswordManagerServiceOptions) {
    this.now = options.now ?? Date.now;
    this.sessionMs = options.sessionMs ?? DEFAULT_SESSION_MS;
  }

  async detect(): Promise<PasswordManagerStatus[]> {
    return Promise.all(IDS.map((id) => this.status(id)));
  }

  async status(id: PasswordManagerId): Promise<PasswordManagerStatus> {
    this.assertId(id);
    const detection = await this.detection(id);
    const detected = detection.state !== "missing";
    if (detection.state === "found" && id === "bitwarden" && (await this.isSignedOut())) {
      this.sessions.delete(id);
      const { version } = detection;
      return { id, detected, unlocked: false, version, signedOut: true };
    }
    return {
      id,
      detected,
      unlocked: detected && this.hasSession(id),
      ...(detection.state === "found" ? { version: detection.version } : {}),
      ...(detection.state === "not_answering" ? { notAnswering: true } : {}),
    };
  }

  private detection(id: PasswordManagerId): Promise<Detection> {
    const known = this.found.get(id);
    if (known && known.expiresAt > this.now()) {
      return Promise.resolve({ state: "found", version: known.version });
    }
    let check = this.checks.get(id);
    if (!check) {
      check = this.checkVersion(id).finally(() => this.checks.delete(id));
      this.checks.set(id, check);
    }
    return check;
  }

  private async checkVersion(id: PasswordManagerId): Promise<Detection> {
    try {
      const result = await this.options.exec(BINARY[id], ["--version"], {
        timeoutMs: DETECT_TIMEOUT_MS,
      });
      const version = result.exitCode === 0 ? result.stdout.trim().split(/\r?\n/)[0] : "";
      if (!version) return { state: "not_answering" };
      this.found.set(id, { version, expiresAt: this.now() + DETECTION_TTL_MS });
      return { state: "found", version };
    } catch (error) {
      const missing = (error as { code?: unknown }).code === "ENOENT";
      return { state: missing ? "missing" : "not_answering" };
    }
  }

  /**
   * Obtains a session token. Bitwarden needs the master password (passed by environment
   * variable, never on the command line). 1Password uses its desktop-app integration
   * when no password is given.
   */
  async unlock(id: PasswordManagerId, masterPassword?: string): Promise<void> {
    this.assertId(id);
    if ((await this.requireDetected(id)).signedOut) {
      return fail(
        "PASSWORD_MANAGER_SIGNED_OUT",
        "Bitwarden is signed out. Run `bw login` on this computer, then unlock it here.",
      );
    }
    let result: ExecResult;
    try {
      if (id === "bitwarden") {
        if (!masterPassword) {
          return fail("PASSWORD_MANAGER_UNLOCK_FAILED", "Enter your Bitwarden master password.");
        }
        result = await this.options.exec(
          "bw",
          ["unlock", "--passwordenv", "AMBLE_BW_MASTER", "--raw", "--nointeraction"],
          { env: { AMBLE_BW_MASTER: masterPassword }, timeoutMs: TIMEOUT_MS },
        );
      } else {
        result = await this.options.exec("op", ["signin", "--raw"], {
          stdin: masterPassword ? `${masterPassword}\n` : undefined,
          timeoutMs: TIMEOUT_MS,
        });
      }
    } catch (error) {
      if (error instanceof PasswordManagerError) throw error;
      return fail("PASSWORD_MANAGER_UNLOCK_FAILED", "The password manager could not be unlocked.");
    }
    const token = result.stdout.trim();
    if (result.exitCode !== 0 || !token) {
      return fail("PASSWORD_MANAGER_UNLOCK_FAILED", "The password manager could not be unlocked.");
    }
    this.sessions.set(id, { token, expiresAt: this.now() + this.sessionMs });
    if (id === "bitwarden") await this.syncBitwarden(token);
  }

  /**
   * Drops the session at once, then tells Bitwarden to lock so the token it issued stops working.
   * 1Password has no equivalent for a raw session token.
   */
  async lock(id?: PasswordManagerId): Promise<void> {
    const bitwarden = !id || id === "bitwarden" ? this.sessions.get("bitwarden") : undefined;
    if (id) this.sessions.delete(id);
    else this.sessions.clear();
    if (!bitwarden) return;
    try {
      await this.options.exec("bw", ["lock", "--nointeraction"], {
        env: { BW_SESSION: bitwarden.token },
        timeoutMs: TIMEOUT_MS,
      });
    } catch {
      // The token is already forgotten here; an unreachable tool cannot undo that.
    }
  }

  /**
   * Finds a login for `url` and passes it to `fill`. The credentials are not returned,
   * so the caller cannot forward them to an agent. When `approve` is given, nothing is filled
   * until it says yes. Returns the saved item's display name.
   */
  async fillLogin(
    id: PasswordManagerId,
    url: string,
    fill: (credentials: LoginCredentials) => Promise<void>,
    approve?: (itemName: string) => Promise<boolean>,
  ): Promise<{ itemName: string; declined?: boolean }> {
    this.assertId(id);
    const parsed = parseHttpUrl(url);
    const token = this.requireSession(id);
    const found =
      id === "bitwarden"
        ? await this.findBitwarden(token, parsed)
        : await this.findOnePassword(token, parsed);
    if (approve) {
      if (!(await approve(found.name))) return { itemName: found.name, declined: true };
      // Locking or turning the manager off while the person decides withdraws the login.
      if (this.requireSession(id) !== token) {
        return fail("PASSWORD_MANAGER_LOCKED", "The password manager was locked.");
      }
    }
    await fill({ username: found.username, password: found.password });
    return { itemName: found.name };
  }

  /** Best effort: an offline computer still has the copy from the last successful sync. */
  private async syncBitwarden(token: string): Promise<void> {
    try {
      await this.options.exec("bw", ["sync", "--nointeraction"], {
        env: { BW_SESSION: token },
        timeoutMs: TIMEOUT_MS,
      });
    } catch {
      // Keep the local copy.
    }
  }

  private async isSignedOut(): Promise<boolean> {
    try {
      const result = await this.options.exec("bw", ["status", "--nointeraction"], {
        timeoutMs: DETECT_TIMEOUT_MS,
      });
      return asRecord(JSON.parse(result.stdout))?.status === "unauthenticated";
    } catch {
      // An older tool or a slow start: let unlock report the real problem.
      return false;
    }
  }

  private async findBitwarden(
    token: string,
    url: URL,
  ): Promise<LoginCredentials & { name: string }> {
    const saved = await this.searchBitwarden(token, url);
    if (saved) return saved;
    // The login may have been saved on another device since the last sync.
    await this.syncBitwarden(token);
    const synced = await this.searchBitwarden(token, url);
    return synced ?? fail("PASSWORD_MANAGER_NO_LOGIN", `No saved login for ${url.hostname}.`);
  }

  private async searchBitwarden(
    token: string,
    url: URL,
  ): Promise<(LoginCredentials & { name: string }) | null> {
    // The token travels in the child's environment, never in its argument list.
    const result = await this.run("bw", ["list", "items", "--url", url.origin, "--nointeraction"], {
      BW_SESSION: token,
    });
    const items = parseJson(result.stdout);
    if (!Array.isArray(items)) {
      return fail(
        "PASSWORD_MANAGER_LOOKUP_FAILED",
        "The password manager returned unexpected data.",
      );
    }
    for (const item of items) {
      const record = asRecord(item);
      const login = asRecord(record?.login);
      if (!record || !login) continue;
      const uris = Array.isArray(login.uris) ? login.uris : [];
      if (!uris.some((uri) => originOf(asRecord(uri)?.uri) === url.origin)) continue;
      if (typeof login.username === "string" && typeof login.password === "string") {
        return {
          name: typeof record.name === "string" ? record.name : url.hostname,
          username: login.username,
          password: login.password,
        };
      }
    }
    return null;
  }

  private async findOnePassword(
    token: string,
    url: URL,
  ): Promise<LoginCredentials & { name: string }> {
    const env = { OP_SESSION: token };
    const list = await this.run(
      "op",
      ["item", "list", "--categories", "Login", "--url", url.hostname, "--format", "json"],
      env,
    );
    const items = parseJson(list.stdout);
    const first =
      (Array.isArray(items) ? items : [])
        .map(asRecord)
        .find(
          (item) =>
            Array.isArray(item?.urls) &&
            item.urls.some((entry: unknown) => originOf(asRecord(entry)?.href) === url.origin),
        ) ?? null;
    if (!first || typeof first.id !== "string") {
      return fail("PASSWORD_MANAGER_NO_LOGIN", `No saved login for ${url.hostname}.`);
    }
    const got = await this.run(
      "op",
      ["item", "get", first.id, "--fields", "username,password", "--reveal", "--format", "json"],
      env,
    );
    const fields = parseJson(got.stdout);
    let username: string | undefined;
    let password: string | undefined;
    for (const field of Array.isArray(fields) ? fields : []) {
      const record = asRecord(field);
      if (record?.id === "username" && typeof record.value === "string") username = record.value;
      if (record?.id === "password" && typeof record.value === "string") password = record.value;
    }
    if (username === undefined || password === undefined) {
      return fail("PASSWORD_MANAGER_NO_LOGIN", `No saved login for ${url.hostname}.`);
    }
    return {
      name: typeof first.title === "string" ? first.title : url.hostname,
      username,
      password,
    };
  }

  private async run(
    file: string,
    args: string[],
    env?: Record<string, string>,
  ): Promise<ExecResult> {
    let result: ExecResult;
    try {
      result = await this.options.exec(file, args, { env, timeoutMs: TIMEOUT_MS });
    } catch {
      return fail("PASSWORD_MANAGER_LOOKUP_FAILED", "The password manager could not be reached.");
    }
    if (result.exitCode !== 0) {
      return fail("PASSWORD_MANAGER_LOOKUP_FAILED", "The password manager rejected the request.");
    }
    return result;
  }

  private assertId(id: unknown): asserts id is PasswordManagerId {
    if (typeof id !== "string" || !IDS.includes(id as PasswordManagerId)) {
      fail("PASSWORD_MANAGER_UNKNOWN", "Unknown password manager.");
    }
  }

  private async requireDetected(id: PasswordManagerId): Promise<PasswordManagerStatus> {
    const status = await this.status(id);
    if (!status.detected) {
      fail("PASSWORD_MANAGER_NOT_DETECTED", `Install the ${BINARY[id]} command-line tool first.`);
    }
    return status;
  }

  private hasSession(id: PasswordManagerId): boolean {
    const session = this.sessions.get(id);
    if (!session) return false;
    if (session.expiresAt <= this.now()) {
      this.sessions.delete(id);
      return false;
    }
    return true;
  }

  private requireSession(id: PasswordManagerId): string {
    const session = this.hasSession(id) ? this.sessions.get(id) : undefined;
    if (!session) {
      return fail("PASSWORD_MANAGER_LOCKED", "Unlock the password manager to use a saved login.");
    }
    return session.token;
  }
}
