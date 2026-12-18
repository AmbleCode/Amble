/** @vitest-environment jsdom */
import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Buffer } from "buffer";
import { useProjectTestsAction } from "./tests-button";
import { useTestEvidenceStore, testEvidenceKey } from "@/features/verification/project-tests";
const fixture = vi.hoisted(() => ({
  cwd: "/approved",
  client: {
    readFile: vi.fn(),
    getCheckoutDiff: vi.fn(),
    createTerminal: vi.fn(),
  },
  cache: vi.fn(),
  upsert: vi.fn(),
  error: vi.fn(),
  show: vi.fn(),
  remember: vi.fn(async () => false),
}));
vi.mock("@/features/verification/verification-runs/recording/index", () => ({
  rememberVerificationStart: fixture.remember,
  verificationRunJournal: {},
}));
vi.mock("@/features/verification/verification-runs/recording", () => ({
  rememberVerificationStart: fixture.remember,
  verificationRunJournal: {},
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspaceDirectory: () => fixture.cwd,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ setQueryData: fixture.cache }),
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ error: fixture.error, show: fixture.show }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/screens/workspace/terminals/state", () => ({
  buildTerminalsQueryKey: () => ["existing-terminal-owner"],
  upsertCreatedTerminalPayload: fixture.upsert,
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useTestEvidenceStore.setState({ records: {} });
  fixture.cwd = "/approved";
});
it("opens host-owned Tests terminal, registers scope evidence, and keeps the existing terminal cache owner", async () => {
  fixture.client.readFile.mockResolvedValue({
    bytes: Buffer.from('{"scripts":{"test":"node --test"}}'),
  });
  fixture.client.getCheckoutDiff.mockResolvedValue({ files: [], error: null });
  fixture.client.createTerminal.mockResolvedValue({
    terminal: { id: "tests", cwd: "/approved" },
    error: null,
  });
  const { result } = renderHook(() =>
    useProjectTestsAction({ serverId: "host", workspaceId: "workspace" }),
  );
  await act(async () => {
    await result.current.run();
  });
  expect(fixture.client.createTerminal).toHaveBeenCalledWith(
    "/approved",
    "Tests",
    undefined,
    expect.objectContaining({
      command: "node",
      workspaceId: "workspace",
      args: expect.arrayContaining(["npm-exit", "test"]),
    }),
  );
  expect(fixture.cache).toHaveBeenCalledWith(["existing-terminal-owner"], expect.any(Function));
  expect(fixture.remember).toHaveBeenCalledWith(
    expect.objectContaining({
      client: fixture.client,
      scope: { serverId: "host", workspaceId: "workspace", cwd: "/approved" },
      run: expect.objectContaining({ terminalId: "tests" }),
    }),
  );
  // Failed device persistence does not change the host terminal launch or its existing controls.
  expect(fixture.show).toHaveBeenCalledWith("Tests started in the Tests terminal.");
  expect(
    useTestEvidenceStore.getState().records[
      testEvidenceKey({
        serverId: "host",
        cwd: "/approved",
        workspaceId: "workspace",
      })
    ]?.run.terminalId,
  ).toBe("tests");
});
it("does not launch after the selected workspace changes during manifest lookup", async () => {
  let finish!: (value: { bytes: Buffer }) => void;
  fixture.client.readFile.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { result, rerender } = renderHook(() =>
    useProjectTestsAction({ serverId: "host", workspaceId: "workspace" }),
  );
  let run!: ReturnType<typeof result.current.run>;
  act(() => {
    run = result.current.run();
  });
  fixture.cwd = "/different";
  rerender();
  await act(async () => {
    finish({ bytes: Buffer.from('{"scripts":{"test":"vitest run"}}') });
    await run;
  });
  expect(fixture.client.createTerminal).not.toHaveBeenCalled();
  expect(fixture.client.getCheckoutDiff).not.toHaveBeenCalled();
  expect(fixture.show).not.toHaveBeenCalled();
});
it("retains refusal and does not register fabricated evidence", async () => {
  fixture.client.readFile.mockResolvedValue({
    bytes: Buffer.from('{"scripts":{"test":"vitest run"}}'),
  });
  fixture.client.getCheckoutDiff.mockResolvedValue({ files: [], error: null });
  fixture.client.createTerminal.mockResolvedValue({
    terminal: null,
    error: "DENIED",
  });
  const { result } = renderHook(() =>
    useProjectTestsAction({ serverId: "host", workspaceId: "workspace" }),
  );
  await act(async () => {
    await result.current.run();
  });
  expect(fixture.error).toHaveBeenCalledWith(expect.stringContaining("PROJECT_TESTS_FAILED"));
  expect(useTestEvidenceStore.getState().records).toEqual({});
});

it("restricts a selected check to plain Playwright and retains the shared terminal/history registration", async () => {
  fixture.client.readFile.mockResolvedValue({
    bytes: Buffer.from('{"scripts":{"test":"playwright test"}}'),
  });
  fixture.client.getCheckoutDiff.mockResolvedValue({ files: [], error: null });
  fixture.client.createTerminal.mockResolvedValue({
    terminal: { id: "selected", cwd: "/approved" },
    error: null,
  });
  const { result } = renderHook(() =>
    useProjectTestsAction({ serverId: "host", workspaceId: "workspace" }),
  );
  await act(async () => {
    await result.current.runSelected("e2e/login.spec.ts", "a".repeat(64));
  });
  expect(fixture.client.createTerminal).toHaveBeenCalledWith(
    "/approved",
    "Tests",
    undefined,
    expect.objectContaining({
      args: expect.arrayContaining(["playwright-json", "e2e/login.spec.ts", "a".repeat(64)]),
    }),
  );
  expect(fixture.remember).toHaveBeenCalled();
});
it("never launches a whole suite when selected replay is unsupported or its originating sheet closes", async () => {
  fixture.client.readFile.mockResolvedValue({
    bytes: Buffer.from('{"scripts":{"test":"vitest run"}}'),
  });
  const { result } = renderHook(() =>
    useProjectTestsAction({ serverId: "host", workspaceId: "workspace" }),
  );
  await act(async () => {
    await result.current.runSelected("e2e/login.spec.ts", "a".repeat(64));
  });
  expect(fixture.client.createTerminal).not.toHaveBeenCalled();
  fixture.client.readFile.mockResolvedValue({
    bytes: Buffer.from('{"scripts":{"test":"playwright test"}}'),
  });
  await act(async () => {
    await result.current.runSelected("e2e/login.spec.ts", "a".repeat(64), () => false);
  });
  expect(fixture.client.createTerminal).not.toHaveBeenCalled();
});
