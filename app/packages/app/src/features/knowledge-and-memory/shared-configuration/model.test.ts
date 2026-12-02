import { expect, test, vi } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { ConfigurationForm } from "./model";
import { exportDocument } from "./document";
import { configurationTransport, profileSnapshot } from "./transport";
const profile = { id: "a", name: "A", provider: "claude" };
const revision = "a".repeat(64);
test("preview never writes; explicit save uses the reviewed revision", async () => {
  const read = vi.fn(async () => ({ profiles: [profile], revision }));
  const apply = vi.fn(async () => {});
  const form = new ConfigurationForm({ read, apply }, vi.fn());
  form.setRaw(exportDocument([profile]));
  await form.reviewImport();
  expect(apply).not.toHaveBeenCalled();
  await form.apply();
  expect(apply).toHaveBeenCalledWith(revision, [profile]);
  expect(form.getSnapshot().saved).toBe(true);
  await form.apply();
  expect(apply).toHaveBeenCalledTimes(1);
});
test("race denial invalidates result and keeps pasted draft for rereview", async () => {
  const apply = vi.fn(async () => {
    throw new Error("CHANGED");
  });
  const form = new ConfigurationForm(
    { read: async () => ({ profiles: [profile], revision }), apply },
    vi.fn(),
  );
  const raw = exportDocument([profile]);
  form.setRaw(raw);
  await form.reviewImport();
  await form.apply();
  expect(form.getSnapshot()).toMatchObject({ raw, saved: false, review: null });
  await form.apply();
  expect(apply).toHaveBeenCalledTimes(1);
});
test("late response cannot restore changed or closed draft", async () => {
  let resolve!: (value: { profiles: (typeof profile)[]; revision: string }) => void;
  const form = new ConfigurationForm(
    {
      read: () =>
        new Promise((done) => {
          resolve = done;
        }),
      apply: vi.fn(),
    },
    vi.fn(),
  );
  form.setRaw(exportDocument([profile]));
  const pending = form.reviewImport();
  form.setRaw("invalid new draft");
  resolve({ profiles: [profile], revision });
  await pending;
  expect(form.getSnapshot().review).toBeNull();
  form.close();
  form.prepareExport([profile]);
  expect(form.getSnapshot().preview).toBe("");
});
test("transport removal cancels pending read and retains raw draft", async () => {
  let resolve!: (value: { profiles: (typeof profile)[]; revision: string }) => void;
  const form = new ConfigurationForm(
    {
      read: () =>
        new Promise((done) => {
          resolve = done;
        }),
      apply: vi.fn(),
    },
    vi.fn(),
  );
  const raw = exportDocument([profile]);
  form.setRaw(raw);
  const pending = form.reviewImport();
  form.setTransport(null);
  resolve({ profiles: [profile], revision });
  await pending;
  expect(form.getSnapshot()).toMatchObject({ raw, review: null, busy: false, saved: false });
  expect(form.getSnapshot().error).toContain("CONNECTION_CHANGED");
});
test("new transport invalidates pending save success and permits a fresh review", async () => {
  let finish!: () => void;
  const original = {
    read: async () => ({ profiles: [profile], revision }),
    apply: () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  };
  const replacement = {
    read: async () => ({
      profiles: [{ ...profile, name: "new host state" }],
      revision: "b".repeat(64),
    }),
    apply: vi.fn(async () => {}),
  };
  const form = new ConfigurationForm(original, vi.fn());
  form.setRaw(exportDocument([profile]));
  await form.reviewImport();
  const pending = form.apply();
  form.setTransport(replacement);
  finish();
  await pending;
  expect(form.getSnapshot()).toMatchObject({ saved: false, review: null, busy: false });
  await form.reviewImport();
  expect(form.getSnapshot().snapshot?.revision).toBe("b".repeat(64));
  expect(form.getSnapshot().review?.profiles[0].name).toBe("new host state");
});
test("review bounds work without TextEncoder", async () => {
  vi.stubGlobal("TextEncoder", undefined);
  try {
    const form = new ConfigurationForm(
      { read: async () => ({ profiles: [profile], revision }), apply: vi.fn() },
      vi.fn(),
    );
    form.setRaw(exportDocument([profile]));
    await form.reviewImport();
    expect(form.getSnapshot().review?.unresolved).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
test("old host is export-only; unsupported metadata never reports success", async () => {
  const read = vi.fn();
  const patch = vi.fn();
  expect(configurationTransport(false, read, patch)).toBeNull();
  expect(() =>
    profileSnapshot(
      MutableDaemonConfigSchema.parse({ mcp: { injectIntoAgents: false }, agentProfiles: [] }),
    ),
  ).toThrow("UNSUPPORTED");
  expect(read).not.toHaveBeenCalled();
  expect(patch).not.toHaveBeenCalled();
});
test("advertised host still requires metadata and cannot silently ignore an import", async () => {
  const original = MutableDaemonConfigSchema.parse({
    relay: { enabled: true },
    mcp: { enabled: true, injectIntoAgents: false },
    browserTools: { enabled: false },
    agentProfiles: [profile],
  });
  const transport = configurationTransport(
    true,
    async () => ({ config: original }),
    async () => original,
  )!;
  await expect(transport.read()).rejects.toThrow("UNSUPPORTED");
  await expect(transport.apply(revision, [profile])).rejects.toThrow("UNSUPPORTED");
  const ignored = configurationTransport(
    true,
    async () => ({ config: original }),
    async () => ({ ...original, sharedAgentProfiles: { version: 1, revision } }),
  )!;
  await expect(ignored.apply(revision, [{ ...profile, name: "incoming" }])).rejects.toThrow(
    "RESULT_MISMATCH",
  );
});
test("export is explicit and copies exact preview", async () => {
  const copy = vi.fn(async () => {});
  const form = new ConfigurationForm(null, copy);
  form.prepareExport([profile]);
  expect(copy).not.toHaveBeenCalled();
  await form.exportPreview();
  expect(copy).toHaveBeenCalledWith(form.getSnapshot().preview);
});
test("merged union is bounded before offering a save", async () => {
  const local = Array.from({ length: 100 }, (_, i) => ({
    id: `local-${i}`,
    name: "Local",
    provider: "claude",
  }));
  const incoming = Array.from({ length: 100 }, (_, i) => ({
    id: `incoming-${i}`,
    name: "Incoming",
    provider: "claude",
  }));
  const apply = vi.fn();
  const form = new ConfigurationForm(
    { read: async () => ({ profiles: local, revision }), apply },
    vi.fn(),
  );
  form.setRaw(
    JSON.stringify({ format: "amble-agent-profiles", version: 1, base: [], profiles: incoming }),
  );
  await form.reviewImport();
  expect(form.getSnapshot().review).toBeNull();
  expect(form.getSnapshot().error).toContain("INVALID");
  await form.apply();
  expect(apply).not.toHaveBeenCalled();
});
