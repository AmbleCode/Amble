import type {
  SlackAgentConnectionConfig,
  SlackAgentConnectionStatus,
} from "@getpaseo/protocol/slack-agent";
import type { SlackSetupCredential, SlackSetupPreview } from "./setup-client";

export interface SlackSetupDependencies {
  endpoint: string;
  inspect(code: string): Promise<SlackSetupPreview>;
  consume(code: string): Promise<SlackSetupCredential>;
  configure(config: SlackAgentConnectionConfig): Promise<SlackAgentConnectionStatus>;
  remove(id: string): Promise<void>;
  load(): Promise<{
    connections: SlackAgentConnectionStatus[];
    projects: { id: string; name: string }[];
    providers: string[];
  }>;
}
export function openSlackSetupForm(deps: SlackSetupDependencies) {
  let closed = false,
    generation = 0;
  let credential: SlackSetupCredential | null = null;
  let state = {
    phase: "idle" as "idle" | "loading" | "review" | "saving" | "ready" | "failed",
    setupStarted: false,
    code: "",
    preview: null as SlackSetupPreview | null,
    provider: "claude",
    providerDisplay: "Claude",
    chatEnabled: false,
    channelId: null as string | null,
    channelDisplay: null as string | null,
    projectId: null as string | null,
    projectDisplay: null as string | null,
    projects: [] as { id: string; name: string }[],
    providers: [] as string[],
    connections: [] as SlackAgentConnectionStatus[],
    /** A list has arrived at least once, so an empty one means there are no connections. */
    loaded: false,
    error: null as string | null,
  };
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    if (!closed) {
      state = { ...state, ...patch };
      listeners.forEach((fn) => fn());
    }
  };
  const current = (id: number) => !closed && id === generation;
  const busy = () => state.phase === "loading" || state.phase === "saving";
  const resetError = () => ({ error: null });
  return {
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    close() {
      closed = true;
      generation++;
      credential = null;
      listeners.clear();
    },
    startSetup() {
      publish({ setupStarted: true });
    },
    setCode(code: string) {
      if (busy()) return;
      generation++;
      credential = null;
      publish({ code: code.trim(), preview: null, phase: "idle", ...resetError() });
    },
    setProvider(provider: string, label: string) {
      if (!busy()) publish({ provider, providerDisplay: label, ...resetError() });
    },
    setChatEnabled(chatEnabled: boolean) {
      if (!busy()) publish({ chatEnabled, ...resetError() });
    },
    setChannel(channelId: string, label: string) {
      if (!busy()) publish({ channelId, channelDisplay: label, ...resetError() });
    },
    setProject(projectId: string | null, label: string) {
      if (!busy())
        publish({ projectId, projectDisplay: projectId ? label : null, ...resetError() });
    },
    async refresh() {
      if (busy()) return;
      const id = ++generation;
      publish({ phase: "loading", error: null });
      try {
        const data = await deps.load();
        if (current(id))
          publish({ ...data, loaded: true, phase: state.preview ? "review" : "idle" });
      } catch {
        if (current(id))
          publish({
            phase: "failed",
            error:
              "Slack settings could not load. Reconnect this computer and retry. (SLACK_HOST_UNAVAILABLE)",
          });
      }
    },
    async review() {
      if (busy()) return;
      if (!/^[A-Za-z0-9_-]{32,512}$/.test(state.code)) {
        publish({
          error:
            "Enter the setup code from your Amble Slack account page. (SLACK_SETUP_CODE_INVALID)",
        });
        return;
      }
      const id = ++generation;
      publish({ phase: "loading", error: null });
      try {
        const preview = await deps.inspect(state.code);
        if (current(id)) publish({ preview, phase: "review" });
      } catch {
        if (current(id))
          publish({
            phase: "failed",
            error:
              "The setup code is expired or unavailable. Create another code on the Slack account page. (SLACK_SETUP_CODE_UNAVAILABLE)",
          });
      }
    },
    async enable() {
      if (busy() || !state.preview) return;
      if (!state.providers.includes(state.provider)) {
        publish({ error: "Choose an available agent provider. (SLACK_PROVIDER_UNAVAILABLE)" });
        return;
      }
      if (!state.channelId || !selectionChannel(state.preview, state.channelId)) {
        publish({ error: "Choose an approved Slack channel. (SLACK_CHANNEL_REQUIRED)" });
        return;
      }
      if (!state.chatEnabled && !state.projectId) {
        publish({ error: "Allow general chat or choose a project. (SLACK_GRANT_REQUIRED)" });
        return;
      }
      const id = ++generation;
      const selection = state;
      publish({ phase: "saving", error: null });
      try {
        credential ??= await deps.consume(selection.code);
        const preview = selection.preview!;
        if (
          credential.connectionId !== preview.connectionId ||
          credential.installationId !== preview.installationId ||
          credential.teamId !== preview.teamId ||
          credential.userId !== preview.userId ||
          credential.accountId !== preview.accountId
        )
          throw new Error("SLACK_SETUP_IDENTITY_CHANGED");
        if (!current(id)) return;
        const connection = await deps.configure({
          ...credential,
          endpoint: deps.endpoint,
          provider: selection.provider,
          chatEnabled: selection.chatEnabled,
          channels: [{ channelId: selection.channelId!, projectId: selection.projectId }],
          enabled: true,
        });
        if (current(id)) {
          credential = null;
          publish({
            phase: "ready",
            preview: null,
            code: "",
            connections: [
              ...state.connections.filter((c) => c.connectionId !== connection.connectionId),
              connection,
            ],
          });
        }
      } catch {
        if (current(id))
          publish({
            phase: "review",
            error:
              "Slack could not be enabled on this computer. Check the connection and provider, then retry. (SLACK_ENABLE_FAILED)",
          });
      }
    },
    async remove(id: string) {
      if (busy()) return;
      const task = ++generation;
      publish({ phase: "saving", error: null });
      try {
        await deps.remove(id);
        if (current(task))
          publish({
            phase: "idle",
            connections: state.connections.filter((c) => c.connectionId !== id),
          });
      } catch {
        if (current(task))
          publish({
            phase: "failed",
            error: "Disconnect failed. Reconnect this computer and retry. (SLACK_REMOVE_FAILED)",
          });
      }
    },
  };
}
export type SlackSetupForm = ReturnType<typeof openSlackSetupForm>;
function selectionChannel(preview: SlackSetupPreview, id: string) {
  return preview.availableChannels.some((channel) => channel.channelId === id);
}
