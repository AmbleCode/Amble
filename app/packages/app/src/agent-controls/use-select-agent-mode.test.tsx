// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

const setAgentMode = vi.hoisted(() => vi.fn<(agentId: string, modeId: string) => Promise<null>>());
const updatePreferences = vi.hoisted(() => vi.fn(async () => {}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  const useSessionStore = create(() => ({
    sessions: {
      host: {
        client: { setAgentMode },
        agents: new Map([["agent-1", { provider: "claude" }]]),
      },
    } as Record<string, unknown>,
  }));
  return { useSessionStore };
});
vi.mock("@/hooks/use-form-preferences", () => ({
  useFormPreferences: () => ({ updatePreferences }),
  mergeProviderPreferences: (input: unknown) => input,
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => ({ error: toastError }) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/utils/provider-notice-toast", () => ({ showProviderNoticeToast: () => {} }));
vi.mock("@/utils/error-messages", () => ({ toErrorMessage: (error: Error) => error.message }));

import { useSessionStore } from "@/stores/session-store";
import {
  getExplicitModeChoiceMark,
  hasExplicitModeChoiceSince,
  useSelectAgentMode,
  useSetAgentModeTemporarily,
} from "./use-select-agent-mode";

const scope = { serverId: "host", agentId: "agent-1" };

beforeEach(() => {
  setAgentMode.mockReset();
  setAgentMode.mockResolvedValue(null);
  updatePreferences.mockClear();
  toastError.mockClear();
});

test("the Mode pill's selection is saved as the provider default and sent to the host", async () => {
  const { result } = renderHook(() => useSelectAgentMode(scope));
  await act(async () => result.current("acceptEdits"));
  expect(updatePreferences).toHaveBeenCalledOnce();
  expect(setAgentMode).toHaveBeenCalledExactlyOnceWith("agent-1", "acceptEdits");
});

test("a temporary switch never touches the saved provider default", async () => {
  const { result } = renderHook(() => useSetAgentModeTemporarily(scope));
  let accepted: boolean | undefined;
  await act(async () => {
    accepted = await result.current("plan");
  });
  expect(accepted).toBe(true);
  expect(setAgentMode).toHaveBeenCalledExactlyOnceWith("agent-1", "plan");
  expect(updatePreferences).not.toHaveBeenCalled();
});

test("a refused temporary switch reports false, shows the error and saves nothing", async () => {
  setAgentMode.mockRejectedValueOnce(new Error("Mode unavailable"));
  const { result } = renderHook(() => useSetAgentModeTemporarily(scope));
  let accepted: boolean | undefined;
  await act(async () => {
    accepted = await result.current("plan");
  });
  expect(accepted).toBe(false);
  expect(toastError).toHaveBeenCalledWith("Mode unavailable");
  expect(updatePreferences).not.toHaveBeenCalled();
});

test("an unknown agent is neither switched nor saved", async () => {
  const { result } = renderHook(() =>
    useSetAgentModeTemporarily({ serverId: "host", agentId: "missing" }),
  );
  let accepted: boolean | undefined;
  await act(async () => {
    accepted = await result.current("plan");
  });
  expect(accepted).toBe(false);
  expect(setAgentMode).not.toHaveBeenCalled();
});

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<null>((done, fail) => {
    resolve = () => done(null);
    reject = fail;
  });
  return { promise, resolve, reject };
}

test("a later mode request starts only after the earlier one settles", async () => {
  const enter = deferred();
  setAgentMode.mockImplementationOnce(() => enter.promise);
  const temporary = renderHook(() => useSetAgentModeTemporarily(scope));
  const pill = renderHook(() => useSelectAgentMode(scope));

  let entered: Promise<boolean> | undefined;
  let restored: Promise<boolean> | undefined;
  act(() => {
    entered = temporary.result.current("plan");
    restored = temporary.result.current("default");
  });
  // The Mode pill shares the same queue for this agent.
  act(() => pill.result.current("acceptEdits"));
  await act(async () => {});
  expect(setAgentMode.mock.calls).toEqual([["agent-1", "plan"]]);

  await act(async () => enter.resolve());
  await act(async () => {
    await restored;
  });
  await vi.waitFor(() =>
    expect(setAgentMode.mock.calls).toEqual([
      ["agent-1", "plan"],
      ["agent-1", "default"],
      ["agent-1", "acceptEdits"],
    ]),
  );
  expect(await entered).toBe(true);
});

test("a refused request does not block the next one", async () => {
  const enter = deferred();
  setAgentMode.mockImplementationOnce(() => enter.promise);
  const { result } = renderHook(() => useSetAgentModeTemporarily(scope));
  let entered: Promise<boolean> | undefined;
  let restored: Promise<boolean> | undefined;
  act(() => {
    entered = result.current("plan");
    restored = result.current("default");
  });
  await act(async () => enter.reject(new Error("Mode unavailable")));
  expect(await entered).toBe(false);
  expect(await restored).toBe(true);
  expect(setAgentMode.mock.calls).toEqual([
    ["agent-1", "plan"],
    ["agent-1", "default"],
  ]);
});

test("an explicit Mode choice is marked before its request reaches the host", async () => {
  const pending = deferred();
  setAgentMode.mockImplementationOnce(() => pending.promise);
  const temporary = renderHook(() => useSetAgentModeTemporarily(scope));
  const pill = renderHook(() => useSelectAgentMode(scope));
  const before = getExplicitModeChoiceMark("host", "agent-1");
  act(() => {
    void temporary.result.current("plan");
  });
  // Amble's own temporary switch is not the person's choice.
  expect(hasExplicitModeChoiceSince("host", "agent-1", before)).toBe(false);
  act(() => pill.result.current("acceptEdits"));
  // Marked synchronously, while Plan's switch and this choice are both still queued.
  expect(hasExplicitModeChoiceSince("host", "agent-1", before)).toBe(true);
  expect(
    hasExplicitModeChoiceSince(
      "host",
      "other-agent",
      getExplicitModeChoiceMark("host", "other-agent"),
    ),
  ).toBe(false);
  // A marker from another runtime never matches or mismatches: it says nothing.
  expect(
    hasExplicitModeChoiceSince("host", "agent-1", { epoch: "other", sequence: 0, takenAt: 0 }),
  ).toBe(false);
  expect(hasExplicitModeChoiceSince("host", "agent-1", undefined)).toBe(false);
  await act(async () => pending.resolve());
  await vi.waitFor(() => expect(setAgentMode).toHaveBeenCalledTimes(2));
});

test("marker tracking is bounded and a forgotten agent errs toward not restoring", () => {
  const agents = new Map(
    Array.from({ length: 513 }, (_, index) => [`churn-${index}`, { provider: "claude" }]),
  );
  useSessionStore.setState({
    sessions: { host: { client: { setAgentMode }, agents } },
  } as never);
  const { result, rerender } = renderHook(
    (agentId: string) => useSelectAgentMode({ serverId: "host", agentId }),
    { initialProps: "churn-0" },
  );
  act(() => result.current("acceptEdits"));
  const marked = getExplicitModeChoiceMark("host", "churn-0");
  expect(hasExplicitModeChoiceSince("host", "churn-0", marked)).toBe(false);
  for (let index = 1; index <= 512; index += 1) {
    rerender(`churn-${index}`);
    act(() => result.current("acceptEdits"));
  }
  // churn-0 was dropped from tracking. It now reads as a different marker, so a
  // Plan restore is skipped rather than risking overwrite of an unseen choice.
  expect(getExplicitModeChoiceMark("host", "churn-0").sequence).toBe(0);
  expect(hasExplicitModeChoiceSince("host", "churn-0", marked)).toBe(true);
  // Every newer choice took a fresh sequence, so none can equal the old marker.
  expect(getExplicitModeChoiceMark("host", "churn-512").sequence).toBeGreaterThan(marked.sequence);
});

test("a scope marked with no prior choice, then chosen and forgotten, counts as superseded", () => {
  const agents = new Map(
    [
      ["zero", { provider: "claude" }],
      ["quiet", { provider: "claude" }],
    ].concat(
      Array.from({ length: 513 }, (_, index) => [`other-${index}`, { provider: "claude" }]),
    ) as [string, { provider: string }][],
  );
  useSessionStore.setState({
    sessions: { host: { client: { setAgentMode }, agents } },
  } as never);
  // Plan switched while this agent had no tracked choice: the marker's sequence is 0.
  const marked = getExplicitModeChoiceMark("host", "zero");
  expect(marked.sequence).toBe(0);
  const { result, rerender } = renderHook(
    (agentId: string) => useSelectAgentMode({ serverId: "host", agentId }),
    { initialProps: "zero" },
  );
  // The person chooses a Mode for it, then enough other choices forget it again.
  act(() => result.current("acceptEdits"));
  for (let index = 0; index < 513; index += 1) {
    rerender(`other-${index}`);
    act(() => result.current("acceptEdits"));
  }
  expect(getExplicitModeChoiceMark("host", "zero").sequence).toBe(0);
  // Reads 0 again, like the marker, but the choice must still win over a restore.
  expect(hasExplicitModeChoiceSince("host", "zero", marked)).toBe(true);

  // Control: an untracked agent with nothing forgotten since its marker has no choice.
  const quiet = getExplicitModeChoiceMark("host", "quiet");
  expect(hasExplicitModeChoiceSince("host", "quiet", quiet)).toBe(false);
});
