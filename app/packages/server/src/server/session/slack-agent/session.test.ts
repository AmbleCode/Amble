import { describe, it, expect, vi } from 'vitest';
import { createSlackAgentSessionHandler } from './index.js';
const safe = {
  connectionId: 'connection-1',
  installationId: 'installation-1',
  teamId: 'T123',
  userId: 'U123',
  accountId: '00000000-0000-4000-8000-000000000001',
  endpoint: 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack',
  provider: 'claude',
  chatEnabled: false,
  channels: [],
  enabled: true,
};
describe('Slack session composition', () => {
  it('requires an available service', async () => {
    const handle = createSlackAgentSessionHandler({ active: () => true, emit: vi.fn() });
    await expect(
      handle({ type: 'slack.agent.connections.list.request', requestId: 'request-1' }),
    ).rejects.toThrow('SLACK_AGENT_UNAVAILABLE');
  });
  it('does not return a token accidentally supplied by a service', async () => {
    const emit = vi.fn();
    const handle = createSlackAgentSessionHandler({
      active: () => true,
      emit,
      service: {
        list: async () => [{ ...safe, connectionToken: 'secret' }],
        configure: vi.fn(),
        remove: vi.fn(),
      },
    });
    await expect(
      handle({ type: 'slack.agent.connections.list.request', requestId: 'request-1' }),
    ).rejects.toThrow();
    expect(emit).not.toHaveBeenCalled();
  });
  it('sends a correlated redacted response', async () => {
    const emit = vi.fn();
    const handle = createSlackAgentSessionHandler({
      active: () => true,
      emit,
      service: { list: async () => [safe], configure: vi.fn(), remove: vi.fn() },
    });
    await handle({ type: 'slack.agent.connections.list.request', requestId: 'request-1' });
    expect(emit).toHaveBeenCalledWith({
      type: 'slack.agent.connections.list.response',
      payload: { requestId: 'request-1', connections: [safe] },
    });
  });
  it('does not emit after session disposal', async () => {
    const emit = vi.fn();
    const handle = createSlackAgentSessionHandler({
      active: () => false,
      emit,
      service: { list: async () => [safe], configure: vi.fn(), remove: vi.fn() },
    });
    await handle({ type: 'slack.agent.connections.list.request', requestId: 'request-1' });
    expect(emit).not.toHaveBeenCalled();
  });
  it('sets and reports the prompt app without returning tokens, and refuses on an older service', async () => {
    const emit = vi.fn();
    const status = { connectionId: 'connection-1', configured: true, connected: true };
    const setPromptApp = vi.fn(async () => status);
    const handle = createSlackAgentSessionHandler({
      active: () => true,
      emit,
      service: {
        list: async () => [],
        configure: vi.fn(),
        remove: vi.fn(),
        setPromptApp,
        promptAppStatus: () => [status],
      },
    });
    await handle({
      type: 'slack.agent.prompt-app.set.request',
      requestId: 'r1',
      connectionId: 'connection-1',
      app: { botToken: 'xoxb-1111-2222', appToken: 'xapp-1-A1-2222' },
    });
    await handle({ type: 'slack.agent.prompt-app.status.request', requestId: 'r2' });
    expect(emit).toHaveBeenNthCalledWith(1, {
      type: 'slack.agent.prompt-app.set.response',
      payload: { requestId: 'r1', status },
    });
    expect(emit).toHaveBeenNthCalledWith(2, {
      type: 'slack.agent.prompt-app.status.response',
      payload: { requestId: 'r2', apps: [status] },
    });
    expect(JSON.stringify(emit.mock.calls)).not.toContain('xapp');
    const old = createSlackAgentSessionHandler({
      active: () => true,
      emit,
      service: { list: async () => [], configure: vi.fn(), remove: vi.fn() },
    });
    await expect(
      old({ type: 'slack.agent.prompt-app.status.request', requestId: 'r3' }),
    ).rejects.toThrow('SLACK_PROMPT_APP_UNAVAILABLE');
  });
});
