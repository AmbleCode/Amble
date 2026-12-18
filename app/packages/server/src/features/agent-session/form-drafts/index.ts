import type { AgentFormDraftValues } from "@getpaseo/protocol/agent-form-drafts";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_DRAFTS = 256;

/** Unsent form input, in memory only: bounded, gone after a day or a host restart. */
export class FormDraftStore {
  private readonly drafts = new Map<string, { values: AgentFormDraftValues; at: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  get(agentId: string, key: string) {
    const found = this.drafts.get(id(agentId, key));
    if (!found) return null;
    const ageMs = Math.max(0, this.now() - found.at);
    if (ageMs < TTL_MS) return { values: found.values, ageMs };
    this.drafts.delete(id(agentId, key));
    return null;
  }

  set(agentId: string, key: string, values: AgentFormDraftValues | null): void {
    this.drafts.delete(id(agentId, key));
    if (!values) return;
    this.drafts.set(id(agentId, key), { values, at: this.now() });
    const oldest = this.drafts.keys().next();
    if (this.drafts.size > MAX_DRAFTS && !oldest.done) this.drafts.delete(oldest.value);
  }
}

const id = (agentId: string, key: string) => JSON.stringify([agentId, key]);

// One store per host: every session of a host shares its agent manager.
const stores = new WeakMap<object, FormDraftStore>();
export function formDraftStoreFor(host: object): FormDraftStore {
  let store = stores.get(host);
  if (!store) stores.set(host, (store = new FormDraftStore()));
  return store;
}

export interface FormDraftsSessionOptions {
  store: FormDraftStore;
  canRead(): boolean;
  canWrite(): boolean;
  agentExists(agentId: string): Promise<boolean>;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
}

/** `agent.form_draft.*`: reading needs what reading the chat needs, saving what answering needs. */
export class FormDraftsSession {
  constructor(private readonly options: FormDraftsSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (msg.type !== "agent.form_draft.get.request" && msg.type !== "agent.form_draft.set.request")
      return undefined;
    return this.run(msg, source);
  }

  private async run(
    msg: Extract<
      SessionInboundMessage,
      { type: "agent.form_draft.get.request" | "agent.form_draft.set.request" }
    >,
    source?: object,
  ): Promise<void> {
    const { options } = this;
    const reading = msg.type === "agent.form_draft.get.request";
    const allowed = () => (reading ? options.canRead() : options.canWrite());
    let found: { values: AgentFormDraftValues; ageMs: number } | null = null;
    let error: string | null = null;
    try {
      const exists = allowed() && (await options.agentExists(msg.agentId));
      // Checked again after the wait: access can be revoked while the chat is looked up.
      if (!allowed()) error = "AGENT_FORM_DRAFT_DENIED";
      else if (!exists) error = "AGENT_FORM_DRAFT_UNAVAILABLE";
      else if (msg.type === "agent.form_draft.get.request")
        found = options.store.get(msg.agentId, msg.key);
      else options.store.set(msg.agentId, msg.key, msg.values);
    } catch {
      error = "AGENT_FORM_DRAFT_UNAVAILABLE";
    }
    options.emitForSource(
      {
        type: reading ? "agent.form_draft.get.response" : "agent.form_draft.set.response",
        payload: {
          requestId: msg.requestId,
          values: found?.values ?? null,
          ageMs: found?.ageMs ?? null,
          error,
        },
      },
      source,
    );
  }
}
