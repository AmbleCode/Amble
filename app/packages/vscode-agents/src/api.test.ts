import { expect, test, vi } from "vitest";
import { requireAmbleApi } from "./api";

const matchedApi = () => ({
  version: 1,
  capabilities: [
    "opaque-host-scope-v1",
    "independent-agent-sessions-v1",
    "agent-model-snapshot-v1",
    "agent-runtime-settings-v1",
    "provider-catalog-v1",
  ],
  registerAgentExplorer: vi.fn(),
  connection: {
    current: () => ({ selected: false }),
    choose: vi.fn(async () => undefined),
    disconnect: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  },
  createAgentSession: vi.fn(),
  open: vi.fn(async () => undefined),
});

test("the Agents extension reuses the exact Studio API without initiating a connection", () => {
  const api = matchedApi();
  expect(requireAmbleApi(api)).toBe(api);
  expect(api.connection.choose).not.toHaveBeenCalled();
  expect(api.createAgentSession).not.toHaveBeenCalled();
  expect(api.open).not.toHaveBeenCalled();
});

test("the existing base Studio API remains usable without new runtime settings", () => {
  const api = matchedApi();
  api.capabilities = api.capabilities.filter((entry) => entry !== "agent-runtime-settings-v1");
  expect(requireAmbleApi(api)).toBe(api);
  expect(api.connection.choose).not.toHaveBeenCalled();
});

test("older or incomplete Studio exports require an update, never a fallback credential owner", () => {
  const api = matchedApi();
  for (const candidate of [
    undefined,
    null,
    {},
    { ...api, version: 2 },
    { ...api, version: "1" },
    { ...api, connection: undefined },
    { ...api, connection: { ...api.connection, choose: undefined } },
    { ...api, connection: { ...api.connection, disconnect: "command" } },
    { ...api, createAgentSession: undefined },
    { ...api, open: undefined },
    { ...api, capabilities: [] },
    { ...api, registerAgentExplorer: undefined },
  ])
    expect(() => requireAmbleApi(candidate)).toThrow("AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED");
  expect(api.connection.choose).not.toHaveBeenCalled();
});
