import { describe, expect, it, vi } from 'vitest';
import {
  SLACK_PROMPT_APP_APP_ERROR,
  SLACK_PROMPT_APP_BOT_ERROR,
  openSlackPromptAppForm,
  validateSlackPromptAppTokens,
  type SlackPromptAppDependencies,
} from './prompt-app-model';

const BOT = 'xoxb-1111-2222-secretbot';
const APP = 'xapp-1-A1-2222-secretapp';

function fixture(overrides: Partial<SlackPromptAppDependencies> = {}) {
  const deps: SlackPromptAppDependencies = {
    set: vi.fn(async (connectionId, app) => ({
      connectionId,
      configured: app !== null,
      connected: app !== null,
    })),
    status: vi.fn(async () => [{ connectionId: 'c1', configured: true, connected: false }]),
    ...overrides,
  };
  return { deps, model: openSlackPromptAppForm('c1', deps) };
}

describe('validateSlackPromptAppTokens', () => {
  it('checks prefixes with the protocol shapes and never repeats the input', () => {
    expect(validateSlackPromptAppTokens(BOT, APP)).toBeNull();
    expect(validateSlackPromptAppTokens('xoxp-1111-2222', APP)).toBe(SLACK_PROMPT_APP_BOT_ERROR);
    expect(validateSlackPromptAppTokens(BOT, 'xoxb-1111-2222-x')).toBe(SLACK_PROMPT_APP_APP_ERROR);
    expect(validateSlackPromptAppTokens(BOT, 'xapp-bad token')).toBe(SLACK_PROMPT_APP_APP_ERROR);
    expect(validateSlackPromptAppTokens(BOT, 'xapp-bad token')).not.toContain('bad token');
  });
});

describe('Slack prompt app form', () => {
  it('shows host status and starts with no token in state', async () => {
    const { model } = fixture();
    await model.refresh();
    expect(model.getState()).toMatchObject({ configured: true, connected: false, phase: 'idle' });
    expect(JSON.stringify(model.getState())).not.toMatch(/xox|xapp/);
  });

  it('rejects bad tokens locally without calling the host', async () => {
    const { model, deps } = fixture();
    model.setBotToken('nope');
    model.setAppToken(APP);
    await model.save();
    expect(deps.set).not.toHaveBeenCalled();
    expect(model.getState().error).toBe(SLACK_PROMPT_APP_BOT_ERROR);
  });

  it('sends the tokens once, clears them from the form and never echoes them', async () => {
    const { model, deps } = fixture();
    const seen: string[] = [];
    model.subscribe(() => seen.push(JSON.stringify(model.getState())));
    model.setBotToken(` ${BOT} `);
    model.setAppToken(APP);
    expect(model.getState()).toMatchObject({ hasBot: true, hasApp: true, fieldKey: 0 });
    await model.save();
    expect(deps.set).toHaveBeenCalledWith('c1', { botToken: BOT, appToken: APP });
    expect(model.getState()).toMatchObject({
      hasBot: false,
      hasApp: false,
      fieldKey: 1,
      configured: true,
      connected: true,
    });
    expect(seen.join('')).not.toMatch(/xox|xapp|secret/);
    // A second Save has nothing left to send.
    await model.save();
    expect(deps.set).toHaveBeenCalledTimes(1);
  });

  it('keeps tokens out of the error when the host refuses, and does not retain them', async () => {
    const { model, deps } = fixture({
      set: vi.fn(async () => {
        throw new Error(`boom ${BOT} ${APP}`);
      }),
    });
    model.setBotToken(BOT);
    model.setAppToken(APP);
    await model.save();
    const state = model.getState();
    expect(state.phase).toBe('failed');
    expect(state.error).toContain('SLACK_PROMPT_APP_FAILED');
    expect(JSON.stringify(state)).not.toMatch(/xox|xapp|secret/);
    expect(state).toMatchObject({ hasBot: false, hasApp: false });
    await model.save();
    expect(deps.set).toHaveBeenCalledTimes(1);
  });

  it('explains an older host with SLACK_HOST_UPDATE_REQUIRED', async () => {
    const { model } = fixture({
      status: vi.fn(async () => {
        throw new Error('SLACK_HOST_UPDATE_REQUIRED');
      }),
    });
    await model.refresh();
    expect(model.getState().error).toContain('(SLACK_HOST_UPDATE_REQUIRED)');
  });

  it('removes the tokens on the host and shows not set up', async () => {
    const { model, deps } = fixture();
    await model.refresh();
    await model.remove();
    expect(deps.set).toHaveBeenCalledWith('c1', null);
    expect(model.getState()).toMatchObject({ configured: false, connected: false });
  });

  it('ignores a late response after close', async () => {
    let finish!: () => void;
    const { model } = fixture({
      set: () =>
        new Promise((resolve) => {
          finish = () => resolve({ connectionId: 'c1', configured: true, connected: true });
        }),
    });
    model.setBotToken(BOT);
    model.setAppToken(APP);
    const saving = model.save();
    model.close();
    finish();
    await saving;
    expect(model.getState().configured).toBe(false);
  });
});
