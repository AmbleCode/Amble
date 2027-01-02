/** @vitest-environment jsdom */
// Added by Amble Contributors. See app/MODIFICATIONS.md.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import { useCopySignIn } from "./copy-sign-in";

const fixture = vi.hoisted(() => ({
  log: [] as unknown[],
  listed: [] as string[],
  confirmed: false,
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => {
  const client = {
    providerPool: async (input: { operation: string }) => {
      fixture.log.push(input);
      return { entries: fixture.listed.map((id) => ({ connection: { id } })) };
    },
  };
  return { useHostRuntimeClient: () => client };
});
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({ entries: [], refresh: async () => {} }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { providers: {} },
    patchConfig: async (patch: unknown) => {
      fixture.log.push(patch);
    },
  }),
}));
vi.mock("@/provider-settings", () => ({
  createInstanceId: () => "claude-work",
  newInstanceConfig: ({ baseId, name }: { baseId: string; name: string }) => ({
    extends: baseId,
    label: name,
    instanceDir: true,
  }),
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (options: { message: string }) => {
    fixture.log.push(options.message);
    return fixture.confirmed;
  },
}));

const saved = { id: "old", provider: "anthropic", label: "Work" } as PoolEntrySummary;
const created = {
  providers: { "claude-work": { extends: "claude", label: "Work", instanceDir: true } },
};
const removed = { removeProviders: ["claude-work"] };

beforeEach(() => {
  fixture.log = [];
  fixture.listed = [];
  fixture.confirmed = false;
});
afterEach(cleanup);

async function startReplacement() {
  const view = renderHook(() =>
    useCopySignIn({ serverId: "host", onChanged: () => {}, onFailure: () => {} }),
  );
  await act(() => view.result.current.start("claude", saved));
  return view.result;
}

test("replaces the saved login only after the copy has signed in", async () => {
  const result = await startReplacement();
  expect(fixture.log).toEqual([created]);

  fixture.listed = ["claude-work"];
  await act(() => result.current.authenticated());
  await act(() => result.current.finish());

  expect(fixture.log).toEqual([
    created,
    { operation: "replace", provider: "anthropic", id: "old", connectionId: "claude-work" },
    { operation: "list" },
  ]);
});

test("asks before deleting an unfinished copy and leaves the saved login alone", async () => {
  const result = await startReplacement();

  await act(() => result.current.finish());

  expect(fixture.log).toEqual([
    created,
    { operation: "list" },
    "credentialPool.unfinished.message",
  ]);
});

test("deletes the unfinished copy once confirmed", async () => {
  fixture.confirmed = true;
  const result = await startReplacement();

  await act(() => result.current.finish());

  expect(fixture.log.at(-1)).toEqual(removed);
});
