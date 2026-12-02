// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES as HOST } from "@getpaseo/protocol/errors";
import { explainContinueError } from "./continue-on";
import { useProviderContinue, type UseProviderContinueInput } from "./use-provider-continue";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function setup(overrides: Partial<UseProviderContinueInput> = {}) {
  const continueAgentOnProvider = vi.fn(async (_agentId: string, target: { provider: string }) => ({
    provider: target.provider,
  }));
  const props: UseProviderContinueInput = {
    client: { continueAgentOnProvider },
    agentId: "agent-1",
    capabilitySupported: true,
    current: { provider: "claude", model: "opus" },
    ...overrides,
  };
  const hook = renderHook((input: UseProviderContinueInput) => useProviderContinue(input), {
    initialProps: props,
  });
  return { continueAgentOnProvider, hook, props };
}

describe("useProviderContinue", () => {
  test("switches a provider and goes back to idle", async () => {
    const { hook, continueAgentOnProvider } = await setup();
    expect(hook.result.current.state).toBe("idle");
    let outcome: unknown;
    await act(async () => {
      outcome = await hook.result.current.request({ provider: "codex", model: "gpt-5" });
    });
    expect(continueAgentOnProvider).toHaveBeenCalledExactlyOnceWith("agent-1", {
      provider: "codex",
      model: "gpt-5",
    });
    expect(outcome).toEqual({
      status: "switched",
      target: { provider: "codex", model: "gpt-5" },
      provider: "codex",
    });
    expect(hook.result.current.state).toBe("idle");
    expect(hook.result.current.errorMessage).toBeNull();
  });

  test("ignores a second request while one is pending", async () => {
    const gate = deferred<{ provider: string }>();
    const { hook, continueAgentOnProvider } = await setup();
    continueAgentOnProvider.mockReturnValueOnce(gate.promise);
    let first!: Promise<unknown>;
    let second: unknown;
    await act(async () => {
      first = hook.result.current.request({ provider: "codex" });
      second = await hook.result.current.request({ provider: "codex" });
    });
    expect(second).toEqual({ status: "ignored" });
    expect(hook.result.current.state).toBe("pending");
    await act(async () => {
      gate.resolve({ provider: "codex" });
      await first;
    });
    expect(continueAgentOnProvider).toHaveBeenCalledOnce();
    expect(hook.result.current.state).toBe("idle");
  });

  test("a host refusal leaves the chat and shows the explained message", async () => {
    const { hook, continueAgentOnProvider } = await setup();
    continueAgentOnProvider.mockRejectedValueOnce(
      Object.assign(new Error(`${HOST.BUSY}: Wait.`), { code: HOST.BUSY }),
    );
    let outcome: { status: string; code?: string } | undefined;
    await act(async () => {
      outcome = await hook.result.current.request({ provider: "codex" });
    });
    expect(outcome).toMatchObject({ status: "failed", code: HOST.BUSY });
    expect(hook.result.current.state).toBe("error");
    expect(hook.result.current.errorMessage).toBe(explainContinueError(HOST.BUSY));
    expect(hook.result.current.errorCode).toBe(HOST.BUSY);

    act(() => hook.result.current.clearError());
    expect(hook.result.current.state).toBe("idle");

    // A retry after the failure is allowed.
    await act(async () => {
      await hook.result.current.request({ provider: "codex" });
    });
    expect(continueAgentOnProvider).toHaveBeenCalledTimes(2);
    expect(hook.result.current.state).toBe("idle");
  });

  test("an unknown failure maps to a generic recoverable message", async () => {
    const { hook, continueAgentOnProvider } = await setup();
    continueAgentOnProvider.mockRejectedValueOnce(new Error("socket exploded"));
    await act(async () => {
      await hook.result.current.request({ provider: "codex" });
    });
    expect(hook.result.current.state).toBe("error");
    expect(hook.result.current.errorMessage).toMatch(/still on its current provider/);
  });

  test("an unsupported host is unsupported and sends nothing", async () => {
    const { hook, continueAgentOnProvider } = await setup({ capabilitySupported: false });
    expect(hook.result.current.state).toBe("unsupported");
    expect(hook.result.current.errorMessage).toMatch(/Update the host/);
    let outcome: unknown;
    await act(async () => {
      outcome = await hook.result.current.request({ provider: "codex" });
    });
    expect(outcome).toEqual({ status: "blocked", reason: "unsupported-host" });
    expect(continueAgentOnProvider).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe("unsupported");
  });

  test("the same provider and a busy chat are refused before sending", async () => {
    const { hook, continueAgentOnProvider } = await setup({ busy: true });
    let outcome: unknown;
    await act(async () => {
      outcome = await hook.result.current.request({ provider: "codex" });
    });
    expect(outcome).toEqual({ status: "blocked", reason: "busy" });
    expect(hook.result.current.errorMessage).toBe(explainContinueError(HOST.BUSY));
    await act(async () => {
      outcome = await hook.result.current.request({ provider: "claude" });
    });
    expect(outcome).toEqual({ status: "blocked", reason: "same-provider" });
    expect(continueAgentOnProvider).not.toHaveBeenCalled();
  });

  test("a response after unmount does not update state", async () => {
    const gate = deferred<{ provider: string }>();
    const { hook, continueAgentOnProvider } = await setup();
    continueAgentOnProvider.mockReturnValueOnce(gate.promise);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = hook.result.current.request({ provider: "codex" });
    });
    hook.unmount();
    let outcome: unknown;
    await act(async () => {
      gate.resolve({ provider: "codex" });
      outcome = await pending;
    });
    expect(outcome).toEqual({ status: "ignored" });
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  test("a late failure or success for a previous agent is dropped", async () => {
    const gate = deferred<{ provider: string }>();
    const { hook, continueAgentOnProvider, props } = await setup();
    continueAgentOnProvider.mockReturnValueOnce(gate.promise);
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = hook.result.current.request({ provider: "codex" });
    });
    expect(hook.result.current.state).toBe("pending");

    hook.rerender({ ...props, agentId: "agent-2" });
    expect(hook.result.current.state).toBe("idle");

    let outcome: unknown;
    await act(async () => {
      gate.reject(new Error(`${HOST.PROVIDER_UNAVAILABLE}: gone`));
      outcome = await pending;
    });
    expect(outcome).toEqual({ status: "ignored" });
    expect(hook.result.current.state).toBe("idle");
    expect(hook.result.current.errorMessage).toBeNull();

    // The new chat can switch while the old one was still in flight.
    await act(async () => {
      await hook.result.current.request({ provider: "codex" });
    });
    expect(continueAgentOnProvider).toHaveBeenLastCalledWith("agent-2", { provider: "codex" });
    expect(hook.result.current.state).toBe("idle");
  });

  test("an error shown for one chat is not shown on another", async () => {
    const { hook, continueAgentOnProvider, props } = await setup();
    continueAgentOnProvider.mockRejectedValueOnce(new Error(HOST.BUSY));
    await act(async () => {
      await hook.result.current.request({ provider: "codex" });
    });
    expect(hook.result.current.state).toBe("error");
    hook.rerender({ ...props, agentId: "agent-2" });
    expect(hook.result.current.state).toBe("idle");
    expect(hook.result.current.errorMessage).toBeNull();
  });
});
