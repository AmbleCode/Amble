import { constants, existsSync } from "node:fs";
import { mkdir, lstat, open, readdir, realpath, rename, unlink } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";

export const RECIPIENT_DISCLOSURE_VERSION = "amble-store-recipient-20261024-1";
const DENIED = "MAC_APP_STORE_RECIPIENT_CONSENT_REQUIRED";
const INVALID = "MAC_APP_STORE_RECIPIENT_STATE_INVALID";
const MAX_RECIPIENTS = 256;
const DECISIONS_FILE = "recipient-consent.credentials.json";
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
type Decisions = Record<string, { granted: boolean; generation: string }>;

export class RecipientConsentError extends Error {
  constructor(readonly code: typeof DENIED | typeof INVALID) {
    super(
      `${code}: Review Model sharing on this Mac in Settings > AI & agents > Connections, then retry. Your request is kept.`,
    );
    this.name = "RecipientConsentError";
  }
}

export interface RecipientInput {
  purpose: "catalog" | "completion" | "screening";
  provider: string;
  model: string;
  baseUrl: string;
}
interface Descriptor extends RecipientInput {
  id: string;
  disclosureVersion: typeof RECIPIENT_DISCLOSURE_VERSION;
}
export interface RecipientDisclosure {
  purpose: RecipientInput["purpose"];
  id: string;
  provider: string;
  model: string;
  origin: string;
  vendor: string;
  disclosureVersion: typeof RECIPIENT_DISCLOSURE_VERSION;
  dataLabel: string;
  granted: boolean;
}
export interface RecipientConsentScope {
  signal: AbortSignal;
  assertActive(): Promise<void>;
  close(): void;
}

export interface RecipientConsentRuntime {
  openRecipientScope(input: RecipientInput, signal?: AbortSignal): Promise<RecipientConsentScope>;
}

export function createRecipientConsentRuntime(home: string): RecipientConsentRuntime {
  return {
    openRecipientScope: (input, signal) => openRecipientConsentScope({ ...input, home, signal }),
  };
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function descriptor(input: RecipientInput): Descriptor {
  if (!["catalog", "completion", "screening"].includes(input.purpose)) throw new Error(INVALID);
  for (const [value, limit] of [
    [input.provider, 200],
    [input.model, 500],
  ] as const)
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > limit ||
      hasControlCharacter(value)
    )
      throw new Error(INVALID);
  if (typeof input.baseUrl !== "string" || input.baseUrl.length > 2048) throw new Error(INVALID);
  let url: URL;
  try {
    url = new URL(input.baseUrl);
  } catch {
    throw new Error(INVALID);
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(INVALID);
  const bound = {
    purpose: input.purpose,
    provider: input.provider,
    model: input.model,
    baseUrl: url.href.replace(/\/$/, ""),
  };
  return {
    ...bound,
    id: createHash("sha256")
      .update(JSON.stringify([RECIPIENT_DISCLOSURE_VERSION, bound]))
      .digest("hex"),
    disclosureVersion: RECIPIENT_DISCLOSURE_VERSION,
  };
}

function recipientVendor(_value: Descriptor, url: URL): string {
  const vendors: Record<string, string> = {
    "api.openai.com": "OpenAI",
    "api.anthropic.com": "Anthropic",
    "openrouter.ai": "OpenRouter",
    "generativelanguage.googleapis.com": "Google",
    "api.groq.com": "Groq",
  };
  if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return "Local model service";
  return Object.hasOwn(vendors, url.hostname) ? vendors[url.hostname]! : "Configured model service";
}

function recipientData(value: Descriptor): string {
  if (value.purpose === "catalog")
    return "your provider authentication and a request for available model names";
  if (value.purpose === "screening")
    return "your messages, agent instructions, candidate replies and reasoning, project text, tool arguments and tool results";
  return "your messages, agent instructions, and project file contents and tool results used by this agent";
}

function disclose(value: Descriptor, granted: boolean): RecipientDisclosure {
  const url = new URL(value.baseUrl);
  return {
    id: value.id,
    purpose: value.purpose,
    provider: value.provider,
    model: value.model,
    origin: url.origin,
    vendor: recipientVendor(value, url),
    disclosureVersion: value.disclosureVersion,
    dataLabel: recipientData(value),
    granted,
  };
}

async function readJson(file: string): Promise<unknown> {
  const info = await lstat(file);
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > 1024 * 1024)
    throw new Error(INVALID);
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const current = await handle.stat();
    if (current.ino !== info.ino || current.dev !== info.dev || current.size > 1024 * 1024)
      throw new Error(INVALID);
    return JSON.parse(await handle.readFile("utf8"));
  } finally {
    await handle.close();
  }
}

/** Main is the only decision writer. Daemon processes register immutable pending destinations. */
export class RecipientConsentRegistry {
  private readonly directory: string;
  private serial: Promise<void> = Promise.resolve();
  constructor(home: string) {
    if (!path.isAbsolute(home)) throw new Error(INVALID);
    // COMPAT(amble-project-folder): decisions recorded by earlier builds stay under `.amble`; remove after 2027-06-30.
    const legacy = path.join(home, ".amble", "mas-recipient-consent-v1");
    this.directory = existsSync(legacy)
      ? legacy
      : path.join(home, ".amble", "mas-recipient-consent-v1");
  }
  private async prepare(): Promise<void> {
    for (const directory of [this.directory, path.join(this.directory, "pending")]) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const info = await lstat(directory);
      if (
        !info.isDirectory() ||
        info.isSymbolicLink() ||
        (await realpath(directory)) !== path.resolve(directory)
      )
        throw new Error(INVALID);
    }
  }
  private async readDescriptor(id: string): Promise<Descriptor> {
    if (!validId(id)) throw new Error(INVALID);
    const value = (await readJson(
      path.join(this.directory, "pending", `${id}.json`),
    )) as Descriptor;
    const expected = descriptor(value);
    if (
      value.id !== id ||
      expected.id !== id ||
      value.disclosureVersion !== RECIPIENT_DISCLOSURE_VERSION
    )
      throw new Error(INVALID);
    return expected;
  }
  private async grants(): Promise<Decisions> {
    let value: unknown;
    try {
      value = await readJson(path.join(this.directory, DECISIONS_FILE));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
    const saved = value as { disclosureVersion?: unknown; decisions?: unknown } | null;
    if (
      saved?.disclosureVersion !== RECIPIENT_DISCLOSURE_VERSION ||
      !saved.decisions ||
      typeof saved.decisions !== "object" ||
      Array.isArray(saved.decisions)
    )
      throw new Error(INVALID);
    const decisions = saved.decisions as Decisions;
    if (
      Object.keys(decisions).length > MAX_RECIPIENTS ||
      Object.entries(decisions).some(
        ([id, decision]) =>
          !validId(id) ||
          !decision ||
          Object.keys(decision).sort().join(",") !== "generation,granted" ||
          typeof decision.granted !== "boolean" ||
          typeof decision.generation !== "string" ||
          !/^[a-f0-9-]{36}$/.test(decision.generation),
      )
    )
      throw new Error(INVALID);
    return decisions;
  }
  async register(input: RecipientInput): Promise<string> {
    const value = descriptor(input);
    await this.prepare();
    const entries = await readdir(path.join(this.directory, "pending"));
    if (
      entries.length > MAX_RECIPIENTS ||
      (entries.length === MAX_RECIPIENTS && !entries.includes(`${value.id}.json`))
    )
      throw new Error(INVALID);
    try {
      const handle = await open(
        path.join(this.directory, "pending", `${value.id}.json`),
        "wx",
        0o600,
      );
      try {
        await handle.writeFile(JSON.stringify(value));
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    await this.readDescriptor(value.id);
    return value.id;
  }
  async list(): Promise<RecipientDisclosure[]> {
    await this.prepare();
    const names = await readdir(path.join(this.directory, "pending"));
    if (names.length > MAX_RECIPIENTS || names.some((name) => !/^[a-f0-9]{64}\.json$/.test(name)))
      throw new Error(INVALID);
    const granted = await this.grants();
    return Promise.all(
      names.sort().map(async (name) => {
        const value = await this.readDescriptor(name.slice(0, -5));
        return disclose(value, granted[value.id]?.granted === true);
      }),
    );
  }
  async isGranted(id: string): Promise<boolean> {
    return (await this.grantGeneration(id)) !== null;
  }
  async grantGeneration(id: string): Promise<string | null> {
    await this.prepare();
    await this.readDescriptor(id);
    const decision = (await this.grants())[id];
    return decision?.granted ? decision.generation : null;
  }
  decide(id: string, granted: boolean): Promise<void> {
    const run = (async () => {
      await this.serial;
      if (typeof granted !== "boolean") throw new Error(INVALID);
      await this.prepare();
      await this.readDescriptor(id);
      const decisions = await this.grants();
      decisions[id] = { granted, generation: randomUUID() };
      if (Object.keys(decisions).length > MAX_RECIPIENTS) throw new Error(INVALID);
      const temporary = path.join(this.directory, `${randomUUID()}.tmp`);
      try {
        const handle = await open(temporary, "wx", 0o600);
        try {
          await handle.writeFile(
            JSON.stringify({ disclosureVersion: RECIPIENT_DISCLOSURE_VERSION, decisions }),
          );
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename(temporary, path.join(this.directory, DECISIONS_FILE));
      } finally {
        await unlink(temporary).catch(() => void 0);
      }
      return void 0;
    })();
    this.serial = run.catch(() => void 0);
    return run;
  }
}

/** No grant is inferred from a provider key, pairing, plan or another model's grant. */
export async function openRecipientConsentScope(
  input: RecipientInput & { home: string; signal?: AbortSignal },
): Promise<RecipientConsentScope> {
  input.signal?.throwIfAborted();
  const registry = new RecipientConsentRegistry(input.home);
  let id: string;
  let generation: string | null;
  try {
    id = await registry.register(input);
    generation = await registry.grantGeneration(id);
    if (!generation) throw new Error(DENIED);
  } catch (error) {
    throw new RecipientConsentError(
      error instanceof Error && error.message === DENIED ? DENIED : INVALID,
    );
  }
  const controller = new AbortController();
  let closed = false,
    checking = false;
  const abort = () => controller.abort(input.signal?.reason ?? new Error(DENIED));
  const assertActive = async () => {
    if (closed) throw new RecipientConsentError(DENIED);
    controller.signal.throwIfAborted();
    try {
      if ((await registry.grantGeneration(id)) !== generation) throw new Error(DENIED);
    } catch {
      controller.abort(new RecipientConsentError(DENIED));
      throw new RecipientConsentError(DENIED);
    }
    controller.signal.throwIfAborted();
  };
  input.signal?.addEventListener("abort", abort, { once: true });
  if (input.signal?.aborted) abort();
  const timer = setInterval(() => {
    if (checking || closed) return;
    checking = true;
    void assertActive()
      .catch(() => {
        return undefined;
      })
      .finally(() => {
        checking = false;
      });
  }, 250);
  timer.unref();
  return {
    signal: controller.signal,
    assertActive,
    close() {
      closed = true;
      clearInterval(timer);
      input.signal?.removeEventListener("abort", abort);
      controller.abort();
    },
  };
}
