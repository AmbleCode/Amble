/** @vitest-environment jsdom */
import type { ReactElement } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRecordedChecks } from "./entry";
import type { RecordingModel } from "./model";
const fixture = vi.hoisted(() => ({
  active: true,
  write: true,
  generation: 1,
  epoch: 1,
  workspace: "workspace",
  query: { setQueryData: vi.fn() },
  client: {
    createTerminal: vi.fn(),
    killTerminal: vi.fn(async () => ({ success: true })),
    sendTerminalInput: vi.fn(),
    listTerminals: vi.fn(async () => ({ terminals: [] })),
    readFile: vi.fn(),
    importFile: vi.fn(),
  },
  run: vi.fn(async () => ({ runId: "run" })),
  workspaceData: {
    workspaceDirectory: "/approved",
    scripts: [
      {
        type: "service",
        scriptName: "dev",
        port: 3000,
        lifecycle: "running",
        backendMode: "shared",
      },
    ],
  },
}));
vi.mock("@/constants/platform", () => ({ getIsElectron: () => true }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => "host" }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => ({
    client: fixture.client,
    clientGeneration: fixture.generation,
    connectionEpoch: fixture.epoch,
    connectionStatus: "online",
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (value: unknown) => unknown) =>
    select({
      sessions: { host: { serverInfo: { permissions: fixture.write ? ["workspace.write"] : [] } } },
    }),
}));
vi.mock("@/stores/session-store-hooks", () => ({ useWorkspace: () => fixture.workspaceData }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => fixture.query }));
vi.mock("@/features/app-development/app-preview", () => ({
  useProjectTestsAction: () => ({ runSelected: fixture.run }),
}));
vi.mock("@/screens/workspace/terminals/state", () => ({
  buildTerminalsQueryKey: () => ["terminals"],
  upsertCreatedTerminalPayload: () => ({}),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }));
vi.mock("./sheet", () => ({ RecordedChecksSheet: () => null }));
const sheet = (value: ReturnType<typeof useRecordedChecks>) =>
  value.sheet as ReactElement<{ model: RecordingModel; visible: boolean; onClose(): void }>;
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.active = true;
  fixture.write = true;
  fixture.workspace += "-next";
});
function useFixture() {
  return useRecordedChecks({
    serverId: "host",
    workspaceId: fixture.workspace,
    url: "http://localhost:3000",
    active: fixture.active,
  });
}
it("opens without processes and hides developer source immediately on permission loss", () => {
  const { result, rerender } = renderHook(useFixture);
  act(() => result.current.open());
  expect(sheet(result.current).props.visible).toBe(true);
  expect(fixture.client.createTerminal).not.toHaveBeenCalled();
  act(() => sheet(result.current).props.model.setSource("// unsent source"));
  fixture.write = false;
  rerender();
  expect(result.current.available).toBe(false);
  expect(sheet(result.current).props.visible).toBe(false);
});
it("fences and stops a recorder returned after its preview became inactive", async () => {
  let finish!: (value: { terminal: { id: string }; error: null }) => void;
  fixture.client.createTerminal.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { result, rerender } = renderHook(useFixture);
  act(() => result.current.open());
  let start!: Promise<void>;
  act(() => {
    start = sheet(result.current).props.model.start();
  });
  fixture.active = false;
  rerender();
  await act(async () => {
    finish({ terminal: { id: "late-recorder" }, error: null });
    await start;
  });
  expect(fixture.client.killTerminal).toHaveBeenCalledWith("late-recorder");
  expect(sheet(result.current).props.visible).toBe(false);
});
it("preserves unsent source when the owning hook unmounts and reopens the same scope", () => {
  const first = renderHook(useFixture);
  act(() => first.result.current.open());
  act(() => sheet(first.result.current).props.model.setSource("// retained review"));
  first.unmount();
  const next = renderHook(useFixture);
  act(() => next.result.current.open());
  expect(sheet(next.result.current).props.model.getSnapshot().source).toBe("// retained review");
  expect(fixture.client.createTerminal).not.toHaveBeenCalled();
});
