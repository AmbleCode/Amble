import { expect, test } from "vitest";
import type { AgentModelDefinition } from "@getpaseo/protocol/agent-types";
import type { AgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import {
  INITIAL_USER_MODIFIED,
  resolveFormStateFromProviderModels,
  type FormInitialValues,
  type FormState,
  type UserModifiedFields,
} from "./resolve-agent-form";
import type { FormPreferences } from "@/hooks/use-form-preferences";

const definition: AgentProviderDefinition = {
  id: "opencode",
  label: "OpenCode",
  description: "",
  defaultModeId: "build",
  modes: [{ id: "build", label: "Build", icon: "ShieldCheck", colorTier: "safe" }],
};
const free: AgentModelDefinition = {
  provider: "opencode",
  id: "opencode/space-bunny-free",
  label: "Space Bunny Free",
  metadata: { cost: { input: 0, output: 0 }, supportsToolCall: true },
};
const paid: AgentModelDefinition = {
  provider: "opencode",
  id: "opencode/paid",
  label: "Paid",
  metadata: { cost: { input: 1, output: 1 }, supportsToolCall: true },
};
const empty: FormState = {
  provider: null,
  model: "",
  modeId: "",
  thinkingOptionId: "",
  systemPrompt: "",
};
function resolve(
  input: {
    initial?: FormInitialValues;
    preferences?: FormPreferences;
    current?: FormState;
    modified?: Partial<UserModifiedFields>;
    multiple?: boolean;
    models?: AgentModelDefinition[];
    disabled?: boolean;
  } = {},
) {
  const definitions = input.disabled ? [] : [definition];
  if (input.multiple) definitions.push({ ...definition, id: "codex", label: "Codex" });
  return resolveFormStateFromProviderModels(
    input.initial,
    input.preferences ?? {},
    new Map([["opencode", input.models ?? [paid, free]]]),
    { ...INITIAL_USER_MODIFIED, ...input.modified },
    input.current ?? empty,
    new Map(definitions.map((entry) => [entry.id, entry])),
  );
}
test("a new OpenCode-only draft starts with its free coding model and existing mode", () => {
  expect(resolve()).toMatchObject({ provider: "opencode", model: free.id, modeId: "build" });
});
test("model discovery after an empty catalog resolves automatically", () => {
  const before = resolve({ models: [] });
  expect(before.provider).toBeNull();
  expect(resolve({ current: before }).model).toBe(free.id);
});
test("another ready provider retains the existing blank-selection behavior", () => {
  expect(resolve({ multiple: true })).toMatchObject({ provider: null, model: "" });
});
test("adding a provider preserves a previously resolved draft model", () => {
  expect(resolve({ current: resolve(), multiple: true }).model).toBe(free.id);
});
test("saved and imported paid choices are never overwritten", () => {
  expect(resolve({ initial: { provider: "opencode", model: paid.id } }).model).toBe(paid.id);
  expect(
    resolve({
      preferences: { provider: "opencode", providerPreferences: { opencode: { model: paid.id } } },
    }).model,
  ).toBe(paid.id);
  expect(resolve({ preferences: { provider: "codex" } }).provider).toBe("codex");
});
test("a user choice and explicit clearing survive catalog refresh", () => {
  expect(
    resolve({
      current: { ...empty, provider: "opencode", model: paid.id },
      modified: { provider: true, model: true },
    }).model,
  ).toBe(paid.id);
  expect(resolve({ modified: { provider: true, model: true } })).toMatchObject({
    provider: null,
    model: "",
  });
});
test("paid-only, unknown-cost and disabled catalogs never become a starter", () => {
  expect(resolve({ models: [paid] })).toMatchObject({ provider: null, model: "" });
  expect(resolve({ models: [{ ...free, metadata: undefined }] }).provider).toBeNull();
  expect(resolve({ disabled: true }).provider).toBeNull();
});
test("a vanished starter is not replaced by a paid model", () => {
  expect(resolve({ current: resolve(), models: [paid] }).model).toBe("");
});
