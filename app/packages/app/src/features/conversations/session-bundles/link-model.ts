import { parseSessionBundle, serializeSessionBundle } from "./format";

export type SessionLinkLifetime = 3600 | 86400 | 604800;
export interface SessionLinkRecord {
  id: string;
  title: string;
  createdAt: string;
  expiresAt: string;
}
export interface CreatedSessionLink extends SessionLinkRecord {
  url: string;
}

/** Hosted account authority is owned by the adapter, never by transcript metadata. */
export interface SessionLinkDependencies {
  create(input: {
    requestId: string;
    bundle: string;
    expiresIn: SessionLinkLifetime;
  }): Promise<CreatedSessionLink>;
  list(): Promise<SessionLinkRecord[]>;
  revoke(id: string): Promise<void>;
  /** Recheck the selected source's current host/project grant immediately before upload. */
  authorizeSource(agentId: string): Promise<void>;
  requestId(): string;
  copy(url: string): Promise<void>;
  open(url: string): Promise<void>;
}

export interface SessionLinkState {
  expiresIn: SessionLinkLifetime;
  created: CreatedSessionLink | null;
  links: SessionLinkRecord[];
  listing: "idle" | "loaded";
  pending: "create" | "list" | "revoke" | "copy" | "open" | null;
  error: string | null;
  copied: boolean;
  unknownCreation: boolean;
}

function checkedUrl(value: string): string {
  const url = new URL(value);
  if (
    (url.origin !== "https://app.amblecode.com" && url.origin !== "https://app.lyrestudio.net") ||
    url.username ||
    url.password ||
    url.search ||
    !/^\/share\/[A-Za-z0-9_-]{16,128}$/.test(url.pathname) ||
    !/^#[A-Za-z0-9_-]{32,256}$/.test(url.hash)
  )
    throw new Error("SESSION_LINK_RESPONSE_INVALID");
  return url.toString();
}

function linkFailure(
  error: unknown,
  kind: NonNullable<SessionLinkState["pending"]>,
  uploaded: boolean,
) {
  const code = error instanceof Error ? error.message : "";
  const known: Record<string, string> = {
    ACCOUNT_AUTH_REQUIRED: "Sign in to your Amble account to create or manage links.",
    SESSION_LINK_SETUP_REQUIRED:
      "Browser sharing is unavailable. Use the clipboard export or try again after the hosted service is configured.",
    SESSION_LINK_LIMIT:
      "Your account has reached the link limit. Revoke an unused link and try again.",
    SESSION_LINK_CONFLICT:
      "This create request has expired or was revoked. Choose Create link to start a new link.",
    SESSION_LINK_INVALID: "This snapshot could not be shared. Preview the conversation again.",
  };
  if (Object.hasOwn(known, code))
    return {
      error: `${code}: ${known[code]}`,
      unknownCreation: false,
      resetRequest: code === "SESSION_LINK_CONFLICT",
    };
  const unknownCreation = kind === "create" && uploaded;
  let message = `SESSION_LINK_${kind.toUpperCase()}_FAILED: Could not complete this action. Check access and the connection, then try again.`;
  if (unknownCreation)
    message =
      "SESSION_LINK_CREATE_UNCONFIRMED: Creation was not confirmed. Refresh your links before trying again.";
  return { error: message, unknownCreation, resetRequest: false };
}

/** Construction, preview changes and opening the sheet never create or upload a link. */
export function openSessionLinkForm(dependencies: SessionLinkDependencies | null) {
  let state: SessionLinkState = {
    expiresIn: 86400,
    created: null,
    links: [],
    listing: "idle",
    pending: null,
    error: null,
    copied: false,
    unknownCreation: false,
  };
  let alive = true;
  let revision = 0;
  let preview: { agentId: string; raw: string } | null = null;
  let request: { key: string; raw: string; expiresIn: SessionLinkLifetime } | null = null;
  let uploadStarted = false;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<SessionLinkState>) => {
    if (!alive) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const active = (generation: number) => alive && revision === generation;
  const run = async (
    kind: NonNullable<SessionLinkState["pending"]>,
    work: (generation: number) => Promise<void>,
  ) => {
    if (!alive || !dependencies || state.pending) return;
    const generation = revision;
    publish({ pending: kind, error: null, copied: false });
    try {
      await work(generation);
    } catch (error) {
      if (active(generation)) {
        const failure = linkFailure(error, kind, uploadStarted);
        if (failure.resetRequest) request = null;
        publish({
          error: failure.error,
          ...(kind === "create" ? { unknownCreation: failure.unknownCreation } : {}),
        });
      }
    } finally {
      if (active(generation)) publish({ pending: null });
    }
  };
  return {
    available: dependencies !== null,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    activate() {
      alive = true;
    },
    close() {
      alive = false;
      revision++;
      state = { ...state, pending: null };
    },
    setPreview(agentId: string | null, raw: string | null) {
      if (preview?.agentId === agentId && preview?.raw === raw) return;
      revision++;
      preview = agentId && raw ? { agentId, raw } : null;
      request = null;
      publish({ created: null, copied: false, error: null, pending: null, unknownCreation: false });
    },
    setLifetime(expiresIn: SessionLinkLifetime) {
      if (state.pending || ![3600, 86400, 604800].includes(expiresIn)) return;
      request = null;
      publish({ expiresIn, created: null, copied: false, unknownCreation: false, error: null });
    },
    create() {
      if (!preview || !dependencies || state.created || state.unknownCreation)
        return Promise.resolve();
      const selected = preview;
      return run("create", async (generation) => {
        uploadStarted = false;
        // Validate and scan the complete reviewed payload. No source reread or truncation.
        const bundle = parseSessionBundle(selected.raw);
        if (
          !bundle.transcript.length ||
          bundle.workingTreeDiff !== null ||
          bundle.verification.length ||
          bundle.transcript.some(
            (entry) => !["user_message", "assistant_message"].includes(entry.kind),
          )
        )
          throw new Error("SESSION_LINK_PREVIEW_INVALID");
        const raw = serializeSessionBundle(bundle);
        if (raw !== selected.raw) throw new Error("SESSION_LINK_PREVIEW_CHANGED");
        await dependencies.authorizeSource(selected.agentId);
        if (!active(generation)) return;
        request ??= { key: dependencies.requestId(), raw, expiresIn: state.expiresIn };
        uploadStarted = true;
        const result = await dependencies.create({
          requestId: request.key,
          bundle: request.raw,
          expiresIn: request.expiresIn,
        });
        if (!active(generation)) return;
        const url = checkedUrl(result.url);
        if (
          !Number.isFinite(Date.parse(result.expiresAt)) ||
          !Number.isFinite(Date.parse(result.createdAt))
        )
          throw new Error("SESSION_LINK_RESPONSE_INVALID");
        publish({
          created: { ...result, url },
          links: [result, ...state.links.filter((link) => link.id !== result.id)],
          unknownCreation: false,
        });
      });
    },
    refresh() {
      return run("list", async (generation) => {
        const links = await dependencies!.list();
        if (active(generation)) publish({ links, listing: "loaded", unknownCreation: false });
      });
    },
    revoke(id: string) {
      if (!state.links.some((link) => link.id === id)) return Promise.resolve();
      return run("revoke", async (generation) => {
        await dependencies!.revoke(id);
        if (active(generation)) {
          // Confirmed revocation ends the previous create intent, including a
          // link discovered by Refresh after an unknown creation response.
          request = null;
          publish({
            links: state.links.filter((link) => link.id !== id),
            created: state.created?.id === id ? null : state.created,
          });
        }
      });
    },
    copy() {
      const created = state.created;
      if (!created) return Promise.resolve();
      return run("copy", async (generation) => {
        await dependencies!.copy(checkedUrl(created.url));
        if (active(generation)) publish({ copied: true });
      });
    },
    open() {
      const created = state.created;
      if (!created) return Promise.resolve();
      return run("open", async () => {
        await dependencies!.open(checkedUrl(created.url));
      });
    },
  };
}
export type SessionLinkForm = ReturnType<typeof openSessionLinkForm>;
