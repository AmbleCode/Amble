/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { daemonConfigQueryKey } from "@/data/daemon-config";
import { useDaemonConfig } from "./use-daemon-config";

const client = vi.hoisted(() => ({ getDaemonConfig: vi.fn() }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(cleanup);

const CONSUMERS = 40;
const base = { idleChatUnloadAfterMinutes: 30 } as unknown as MutableDaemonConfig;

async function countRenders(
  useValue: () => unknown,
  next: (i: number) => Record<string, unknown> = (i) => ({ displayName: `name-${i}` }),
  pushes = 5,
) {
  client.getDaemonConfig.mockResolvedValue({ config: base });
  const queryClient = new QueryClient();
  const renders = { count: 0 };
  function Consumer() {
    useValue();
    renders.count += 1;
    return null;
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  render(
    <>
      {Array.from({ length: CONSUMERS }, (_, i) => (
        <Consumer key={i} />
      ))}
    </>,
    { wrapper },
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  const settled = renders.count;
  // A push that changes an unrelated setting, as a provider toggle does.
  for (let i = 0; i < pushes; i += 1) {
    await act(async () => {
      queryClient.setQueryData(daemonConfigQueryKey("host"), {
        ...base,
        ...next(i),
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
  return renders.count - settled;
}

test("whole-config consumers re-render on every push (measured baseline)", async () => {
  const rerenders = await countRenders(() => useDaemonConfig("host").config);
  expect(rerenders).toBeGreaterThanOrEqual(CONSUMERS * 5);
});

test("selecting one setting does not re-render when another setting changes", async () => {
  const rerenders = await countRenders(
    () => useDaemonConfig("host", ["idleChatUnloadAfterMinutes"]).config,
  );
  expect(rerenders).toBe(0);
});

test("a push that changes the selected setting re-renders each consumer once", async () => {
  const rerenders = await countRenders(
    () => useDaemonConfig("host", ["idleChatUnloadAfterMinutes"]).config,
    () => ({ idleChatUnloadAfterMinutes: 45 }),
    1,
  );
  expect(rerenders).toBe(CONSUMERS);
});

test("an equal but newly allocated selected value does not re-render", async () => {
  const rerenders = await countRenders(
    () => useDaemonConfig("host", ["providers"]).config,
    () => ({ providers: { codex: { enabled: true } } }),
    3,
  );
  // The first push introduces the value; the repeats are structurally equal.
  expect(rerenders).toBeLessThanOrEqual(CONSUMERS);
});
