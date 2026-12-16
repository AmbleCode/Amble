// One pending key request per card. Values exist only as an argument to `respond` and then to
// `writeValues`: they are never stored on the service, emitted, logged or put in a result.
import { randomUUID } from "node:crypto";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentProvider,
} from "@getpaseo/protocol/agent-types";
import {
  gitWouldTrack,
  resolveDestination,
  writeValues,
  type Destination,
  type WriteFailure,
} from "./destination.js";

/** Marker clients use to draw the key card instead of a generic permission prompt. */
export const SECURE_KEYS_METADATA_KEY = "ambleSecureKeys";
export const SECURE_KEYS_PROMPT_NAME = "secure_key_entry";
/**
 * Every id this feature issues starts with this, and every answer to such an id is consumed
 * here whatever its state: late, duplicate, after a restart. That is what keeps an answer's
 * `updatedInput` away from the provider session and the response echo.
 */
export const SECURE_KEYS_ID_PREFIX = "secure-keys:";

export const REQUEST_TTL_MS = 10 * 60_000;
export const MAX_NAMES = 20;
const MAX_VALUE_LENGTH = 16 * 1024;
export const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/u;

export interface SecureKeyPromptManager {
  getAgent(agentId: string): {
    provider: AgentProvider;
    pendingPermissions: ReadonlyMap<string, AgentPermissionRequest>;
  } | null;
  publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void>;
  resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void>;
}

/** What the session knows about who answered. None of it is taken from the client's response. */
export interface SecureKeyResponder {
  owner?: boolean;
  person?: boolean;
  /** Whether this connection may write that file itself or type into a terminal. */
  mayEnterKeys?: (cwd: string, file: string) => Promise<boolean>;
}

export type SecureKeyFailure =
  | WriteFailure
  | "invalid_names"
  | "already_waiting"
  | "device_not_allowed"
  | "no_chat";

export type SecureKeyResult =
  | { status: "saved"; path: string; names: string[] }
  | { status: "dismissed" | "expired" | "cancelled" }
  | { status: "failed"; reason: SecureKeyFailure };

interface Pending {
  agentId: string;
  cwd: string;
  destination: Destination;
  names: readonly string[];
  settle(result: SecureKeyResult): void;
  saving: boolean;
}

const DECLINED: AgentPermissionResponse = { behavior: "deny", selectedActionId: "dismiss" };
const SAVED: AgentPermissionResponse = { behavior: "allow", selectedActionId: "submit" };

export interface SecureKeyEntryPorts {
  manager: SecureKeyPromptManager;
  /** True for paths that are Amble's own state. */
  isProtected(absolute: string): boolean;
  ttlMs?: number;
}

export interface SecureKeyRequestInput {
  agentId: string;
  cwd: string;
  path: string;
  names: readonly string[];
  purpose?: string;
  descriptions?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
}

export class SecureKeyEntry {
  private readonly pending = new Map<string, Pending>();
  /** Chats whose latest message from a person came from a device that cannot enter keys. */
  private readonly limitedChats = new Set<string>();

  constructor(private readonly ports: SecureKeyEntryPorts) {}

  noteSender(agentId: string, mayEnterKeys: boolean): void {
    if (mayEnterKeys) this.limitedChats.delete(agentId);
    else this.limitedChats.add(agentId);
  }

  startedByLimitedDevice(agentId: string): boolean {
    return this.limitedChats.has(agentId);
  }

  async request(input: SecureKeyRequestInput): Promise<SecureKeyResult> {
    const names = [...input.names];
    if (
      names.length === 0 ||
      names.length > MAX_NAMES ||
      new Set(names).size !== names.length ||
      !names.every((name) => NAME_PATTERN.test(name))
    )
      return { status: "failed", reason: "invalid_names" };
    const resolved = await resolveDestination(input.cwd, input.path, this.ports.isProtected);
    if (!resolved.ok) return { status: "failed", reason: resolved.code };
    const { destination } = resolved;
    const gitTracks = await gitWouldTrack(destination);

    const agent = this.ports.manager.getAgent(input.agentId);
    if (!agent) return { status: "failed", reason: "no_chat" };
    if (input.signal?.aborted) return { status: "cancelled" };
    // One card per chat, so a person is never unsure which request their keys go to.
    for (const entry of this.pending.values())
      if (entry.agentId === input.agentId) return { status: "failed", reason: "already_waiting" };

    const id = `${SECURE_KEYS_ID_PREFIX}${randomUUID()}`;
    return new Promise<SecureKeyResult>((resolve) => {
      const abort = () => settle({ status: "cancelled" });
      const timer = setTimeout(
        () => settle({ status: "expired" }),
        this.ports.ttlMs ?? REQUEST_TTL_MS,
      );
      timer.unref?.();
      const settle = (result: SecureKeyResult) => {
        if (!this.pending.delete(id)) return;
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", abort);
        void this.ports.manager
          .resolveSitePrompt(input.agentId, id, result.status === "saved" ? SAVED : DECLINED)
          .catch(() => undefined);
        // eslint-disable-next-line promise/no-multiple-resolved -- Guarded by the delete above.
        resolve(result);
      };
      this.pending.set(id, {
        agentId: input.agentId,
        cwd: input.cwd,
        destination,
        names,
        settle,
        saving: false,
      });
      input.signal?.addEventListener("abort", abort, { once: true });
      this.ports.manager
        .publishSitePrompt(
          input.agentId,
          prompt({ id, provider: agent.provider, input, names, destination, gitTracks }),
        )
        .catch(() => settle({ status: "failed", reason: "no_chat" }));
    });
  }

  /**
   * A client's answer. Null only when the id is not one of this feature's. Otherwise the return
   * value is built from constants: nothing from `response` is echoed, and this never throws.
   */
  async respond(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    responder: SecureKeyResponder,
  ): Promise<AgentPermissionResponse | null> {
    if (!requestId.startsWith(SECURE_KEYS_ID_PREFIX)) return null;
    try {
      const entry = this.pending.get(requestId);
      if (!entry || entry.agentId !== agentId || entry.saving) return { ...DECLINED };
      if (!(await this.mayAnswer(entry, requestId, responder)))
        return { behavior: "deny", message: "This device can't enter keys here." };
      // Re-read after the await: the request may have expired or been answered meanwhile.
      if (this.pending.get(requestId) !== entry || entry.saving) return { ...DECLINED };
      if (response.behavior === "deny") {
        entry.settle({ status: "dismissed" });
        return { ...DECLINED };
      }
      const values = readValues(entry.names, response);
      // An Allow without usable values (a notification button, an older app) leaves the card up.
      if (!values) return { behavior: "deny", message: "Enter every key in Amble." };
      entry.saving = true;
      const written = await writeValues(
        { cwd: entry.cwd, displayed: entry.destination, isProtected: this.ports.isProtected },
        values,
      );
      entry.settle(
        written.ok
          ? { status: "saved", path: entry.destination.relative, names: [...entry.names] }
          : { status: "failed", reason: written.code },
      );
      return written.ok ? { ...SAVED } : { behavior: "deny", message: "The keys were not saved." };
    } catch {
      // Deliberately not rethrown or logged: an error here may describe a value or the file.
      this.pending.get(requestId)?.settle({ status: "failed", reason: "write_failed" });
      return { behavior: "deny", message: "The keys were not saved." };
    }
  }

  private async mayAnswer(
    entry: Pending,
    requestId: string,
    responder: SecureKeyResponder,
  ): Promise<boolean> {
    if (responder.person !== true || !responder.mayEnterKeys) return false;
    const request = this.ports.manager.getAgent(entry.agentId)?.pendingPermissions.get(requestId);
    if (!request) return false;
    // In a chat shared with other people, only the Owner answers (ADR-0357).
    if (request.metadata?.workspaceShare === true && responder.owner !== true) return false;
    return responder.mayEnterKeys(entry.destination.root, entry.destination.relative);
  }
}

function readValues(
  names: readonly string[],
  response: AgentPermissionResponse,
): Map<string, string> | null {
  if (response.behavior !== "allow" || response.selectedActionId !== "submit") return null;
  const raw: unknown = response.updatedInput?.values;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (Object.keys(record).length !== names.length) return null;
  const values = new Map<string, string>();
  for (const name of names) {
    const value = Object.hasOwn(record, name) ? record[name] : undefined;
    if (typeof value !== "string" || !value || value.length > MAX_VALUE_LENGTH) return null;
    if (["\r", "\n", "\0"].some((character) => value.includes(character))) return null;
    values.set(name, value);
  }
  return values;
}

function clip(text: string | undefined, max: number): string | null {
  const clean = text?.replace(/\s+/gu, " ").trim();
  return clean ? clean.slice(0, max) : null;
}

function prompt(args: {
  id: string;
  provider: AgentProvider;
  input: SecureKeyRequestInput;
  names: readonly string[];
  destination: Destination;
  gitTracks: boolean;
}): AgentPermissionRequest {
  const { destination } = args;
  return {
    id: args.id,
    provider: args.provider,
    name: SECURE_KEYS_PROMPT_NAME,
    kind: "other",
    title: `Add keys to ${destination.relative}`,
    description: clip(args.input.purpose, 300) ?? "This agent needs keys to keep going.",
    metadata: {
      [SECURE_KEYS_METADATA_KEY]: {
        path: destination.absolute,
        gitTracks: args.gitTracks,
        fields: args.names.map((name) => ({
          name,
          description: clip(args.input.descriptions?.[name], 200),
        })),
      },
    },
    actions: [
      { id: "submit", label: "Save", behavior: "allow", variant: "primary" },
      { id: "dismiss", label: "Dismiss", behavior: "deny", variant: "secondary" },
    ],
  };
}
