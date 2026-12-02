import { expect, it, vi } from "vitest";
import type { ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";
import { openNativeAccountForm } from "./account-form";
const entry: ProviderKeyEntry = {
  id: "cli-account-work",
  provider: "codex",
  name: "Work",
  enabled: false,
  kind: "cli-account",
};
it("submits the visible trimmed name once and ignores a response after closing", async () => {
  let resolve!: (result: { entries: ProviderKeyEntry[] }) => void;
  const save = vi.fn(
    () =>
      new Promise<{ entries: ProviderKeyEntry[] }>((r) => {
        resolve = r;
      }),
  );
  const onSaved = vi.fn();
  const model = openNativeAccountForm({ save, onSaved });
  model.setName(" Work ");
  const pending = model.submit();
  await model.submit();
  expect(save).toHaveBeenCalledExactlyOnceWith({
    operation: "save-account",
    provider: "codex",
    name: "Work",
  });
  model.close();
  resolve({ entries: [entry] });
  await pending;
  expect(onSaved).not.toHaveBeenCalled();
});
it("validates current edits, retains failed drafts and uses the account operation for rename", async () => {
  const save = vi.fn().mockRejectedValue(new Error("sensitive host details"));
  const model = openNativeAccountForm({ entry, save, onSaved: vi.fn() });
  model.setName(" ");
  await model.submit();
  expect(save).not.toHaveBeenCalled();
  model.setName("Team");
  await model.submit();
  expect(save).toHaveBeenCalledWith({ operation: "edit-account", id: entry.id, name: "Team" });
  expect(model.getState()).toMatchObject({
    name: "Team",
    busy: false,
    error: expect.stringContaining("PROVIDER_ACCOUNT_SAVE_FAILED"),
  });
  expect(model.getState().error).not.toContain("sensitive");
});

it("multi-service accounts submit only an explicitly selected available service", async () => {
  const save = vi.fn(async () => ({
    entries: [
      {
        id: "fixture",
        provider: "omp" as const,
        name: "Work",
        enabled: false,
        kind: "cli-account" as const,
        service: "anthropic",
      },
    ],
  }));
  const saved = vi.fn();
  const model = openNativeAccountForm({
    provider: "omp",
    save,
    onSaved: saved,
    loadServices: async () => [{ id: "anthropic", label: "Anthropic" }],
  });
  model.setName("Work");
  await model.loadServices();
  await model.submit();
  expect(save).not.toHaveBeenCalled();
  model.setService("anthropic", { label: "Anthropic" });
  await model.submit();
  expect(save).toHaveBeenCalledWith({
    operation: "save-account",
    provider: "omp",
    name: "Work",
    service: "anthropic",
  });
  expect(saved).toHaveBeenCalledOnce();
  model.close();
});
