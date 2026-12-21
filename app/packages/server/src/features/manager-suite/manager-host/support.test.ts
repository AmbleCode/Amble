import { expect, test } from "vitest";
import { ManagerSupportSchema } from "@getpaseo/protocol/manager";
import { managerSupport } from "./support.js";
import type { ProviderSnapshotEntry } from "../../../server/agent/agent-sdk-types.js";

const entry = (provider: string): ProviderSnapshotEntry => ({
  provider,
  enabled: true,
  status: "ready",
  models: [{ provider, id: "model", label: "Model" }],
});

test("Codex-only and arbitrarily named provider hosts advertise actual coordinator capabilities without Claude", () => {
  for (const provider of ["codex", "opencode", "custom-adapter", "claude"]) {
    const support = managerSupport({
      entries: () => [entry(provider)],
      unavailableReason: () => undefined,
    });
    expect(ManagerSupportSchema.parse(support)).toMatchObject({
      coordinatorSupported: true,
      backgroundSupported: true,
      supportedProviders: [provider],
      remoteSupported: false,
    });
  }
});

test("the peer assembly advertises cross-computer coordination without a limitation reason", () => {
  const support = managerSupport({
    entries: () => [entry("codex")],
    unavailableReason: () => undefined,
    remote: () => true,
  });
  expect(support.remoteSupported).toBe(true);
  expect(support.reasons.join(" ")).not.toContain("Cross-computer background coordination");
  expect(ManagerSupportSchema.parse(support)).toMatchObject({ remoteSupported: true });
});

test("capability/tool gaps are actionable; disabled, unavailable, remote and model-less resources never qualify", () => {
  const entries: ProviderSnapshotEntry[] = [
    entry("codex"),
    entry("gap"),
    { ...entry("disabled"), enabled: false },
    { ...entry("loading"), status: "loading" },
    { ...entry("missing"), notInstalled: true },
    { ...entry("remote"), remoteSourceServerId: "another-host" },
    { ...entry("no-model"), models: [] },
  ];
  let tools = true;
  const ports = {
    entries: () => entries,
    unavailableReason: (id: string) => {
      if (id === "gap") return "Update this integration for restricted Manager tools.";
      return tools ? undefined : "Enable Amble tools in Agent software.";
    },
  };
  expect(managerSupport(ports).supportedProviders).toEqual(["codex"]);
  expect(managerSupport(ports).reasons.join(" ")).toContain("Update this integration");
  tools = false;
  expect(managerSupport(ports).coordinatorSupported).toBe(false);
  expect(managerSupport(ports).reasons.join(" ")).toContain("Enable Amble tools");
  expect(ManagerSupportSchema.safeParse(managerSupport(ports)).success).toBe(true);
});
