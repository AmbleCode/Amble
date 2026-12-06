import { expect, test } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  isRetiredHostedProviderId,
  isRetiredHostedSelection,
  withoutRetiredHostedProviders,
} from "./index";

const entry = (provider: string, extra: Partial<ProviderSnapshotEntry> = {}) =>
  ({ provider, enabled: true, status: "ready", models: [], ...extra }) as ProviderSnapshotEntry;

test("an older host's amble-ai or managed provider never reaches the picker", () => {
  const local = entry("opencode");
  const entries = [local, entry("amble-ai", { managed: true }), entry("other", { managed: true })];
  expect(withoutRetiredHostedProviders(entries)).toEqual([local]);
});

test("a snapshot without hosted providers keeps its identity", () => {
  const entries = [entry("claude"), entry("opencode")];
  expect(withoutRetiredHostedProviders(entries)).toBe(entries);
  expect(withoutRetiredHostedProviders(undefined)).toBeUndefined();
});

test("recognises saved references to the retired offer and nothing else", () => {
  expect(isRetiredHostedProviderId("amble-ai")).toBe(true);
  expect(isRetiredHostedProviderId("omniroute")).toBe(true);
  expect(isRetiredHostedSelection({ provider: "claude", model: "omniroute/auto" })).toBe(true);
  expect(isRetiredHostedProviderId("amble-routing")).toBe(false);
  expect(isRetiredHostedSelection({ provider: "claude", model: "amble-free" })).toBe(true);
  expect(isRetiredHostedSelection({ provider: "claude", model: "amble-ai/vendor" })).toBe(true);
  expect(isRetiredHostedSelection({ provider: "claude", model: "opus" })).toBe(false);
  expect(isRetiredHostedSelection({})).toBe(false);
});

test("recognises the v0.1.11 lyre-ai spelling of the retired provider", () => {
  expect(isRetiredHostedProviderId("lyre-ai")).toBe(true);
  expect(isRetiredHostedSelection({ provider: "lyre-ai", model: "lyre-ai/auto" })).toBe(true);
});

test("does not treat an empty, unknown or live provider as retired", () => {
  expect(isRetiredHostedProviderId("")).toBe(false);
  expect(isRetiredHostedProviderId("   ")).toBe(false);
  expect(isRetiredHostedProviderId(null)).toBe(false);
  expect(isRetiredHostedProviderId(undefined)).toBe(false);
  expect(isRetiredHostedProviderId("codex")).toBe(false);
  expect(isRetiredHostedProviderId("lyre-routing")).toBe(false);
  expect(isRetiredHostedProviderId("amble-routing")).toBe(false);
  expect(isRetiredHostedSelection({ provider: "codex", model: "" })).toBe(false);
  expect(isRetiredHostedSelection({ provider: "codex", model: "gpt-5.3-codex" })).toBe(false);
});
