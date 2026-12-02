/**
 * Write-only form model for the owner's own Slack app (ADR-0197). The bot token (xoxb-) and
 * app-level token (xapp-) are held in this closure only until Save, are cleared before the request
 * is sent, and are never part of state, errors or logs. Status comes from the host and never
 * contains them.
 */
export interface SlackPromptAppStatus {
  connectionId: string;
  configured: boolean;
  connected: boolean;
}
export interface SlackPromptAppDependencies {
  set(
    connectionId: string,
    app: { botToken: string; appToken: string } | null,
  ): Promise<SlackPromptAppStatus>;
  status(): Promise<SlackPromptAppStatus[]>;
}

// Same shapes as SlackPromptAppBotTokenSchema / SlackPromptAppTokenSchema in the protocol.
const BOT_TOKEN = /^xoxb-[A-Za-z0-9-]+$/;
const APP_TOKEN = /^xapp-[A-Za-z0-9-]+$/;
export const SLACK_PROMPT_APP_BOT_ERROR =
  'The bot token starts with xoxb-. Copy it from OAuth & Permissions in your Slack app. (SLACK_PROMPT_APP_INVALID)';
export const SLACK_PROMPT_APP_APP_ERROR =
  'The app-level token starts with xapp-. Create it under Basic Information with the connections:write scope. (SLACK_PROMPT_APP_INVALID)';
const UPDATE_REQUIRED =
  'Update Amble on this computer to set up code prompts in Slack. (SLACK_HOST_UPDATE_REQUIRED)';

/** The first problem with the two tokens, as a fixed sentence that never repeats the input. */
export function validateSlackPromptAppTokens(botToken: string, appToken: string): string | null {
  if (botToken.length < 10 || botToken.length > 256 || !BOT_TOKEN.test(botToken))
    return SLACK_PROMPT_APP_BOT_ERROR;
  if (appToken.length < 10 || appToken.length > 512 || !APP_TOKEN.test(appToken))
    return SLACK_PROMPT_APP_APP_ERROR;
  return null;
}

export function openSlackPromptAppForm(connectionId: string, deps: SlackPromptAppDependencies) {
  let closed = false,
    generation = 0;
  let botToken = '',
    appToken = '';
  let state = {
    phase: 'idle' as 'idle' | 'loading' | 'saving' | 'failed',
    configured: false,
    connected: false,
    /** Only whether something was typed, so Save can enable. The values are not state. */
    hasBot: false,
    hasApp: false,
    /** Changes after every submit so the inputs remount empty. */
    fieldKey: 0,
    error: null as string | null,
  };
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const current = (id: number) => !closed && id === generation;
  const clearTokens = () => {
    botToken = '';
    appToken = '';
  };
  const failure = (error: unknown) =>
    error instanceof Error && error.message === 'SLACK_HOST_UPDATE_REQUIRED'
      ? UPDATE_REQUIRED
      : 'Slack prompts could not be changed on this computer. Reconnect and retry. (SLACK_PROMPT_APP_FAILED)';
  const apply = (rows: SlackPromptAppStatus[]) => {
    const row = rows.find((r) => r.connectionId === connectionId);
    return { configured: row?.configured === true, connected: row?.connected === true };
  };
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
      clearTokens();
      listeners.clear();
    },
    setBotToken(value: string) {
      botToken = value.trim();
      publish({ hasBot: botToken.length > 0, error: null });
    },
    setAppToken(value: string) {
      appToken = value.trim();
      publish({ hasApp: appToken.length > 0, error: null });
    },
    async refresh() {
      if (state.phase === 'loading' || state.phase === 'saving') return;
      const id = ++generation;
      publish({ phase: 'loading', error: null });
      try {
        const rows = await deps.status();
        if (current(id)) publish({ ...apply(rows), phase: 'idle' });
      } catch (error) {
        if (current(id)) publish({ phase: 'failed', error: failure(error) });
      }
    },
    async save() {
      if (state.phase === 'loading' || state.phase === 'saving') return;
      const problem = validateSlackPromptAppTokens(botToken, appToken);
      if (problem) {
        publish({ error: problem });
        return;
      }
      const app = { botToken, appToken };
      // Cleared before the request, so a failure never leaves the tokens in the form.
      clearTokens();
      const id = ++generation;
      publish({
        phase: 'saving',
        error: null,
        hasBot: false,
        hasApp: false,
        fieldKey: state.fieldKey + 1,
      });
      try {
        const status = await deps.set(connectionId, app);
        if (current(id)) publish({ ...apply([status]), phase: 'idle' });
      } catch (error) {
        if (current(id)) publish({ phase: 'failed', error: failure(error) });
      }
    },
    async remove() {
      if (state.phase === 'loading' || state.phase === 'saving') return;
      clearTokens();
      const id = ++generation;
      publish({
        phase: 'saving',
        error: null,
        hasBot: false,
        hasApp: false,
        fieldKey: state.fieldKey + 1,
      });
      try {
        await deps.set(connectionId, null);
        if (current(id)) publish({ configured: false, connected: false, phase: 'idle' });
      } catch (error) {
        if (current(id)) publish({ phase: 'failed', error: failure(error) });
      }
    },
  };
}
export type SlackPromptAppForm = ReturnType<typeof openSlackPromptAppForm>;
