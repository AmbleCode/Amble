import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));

import { previousStorageKeys, withLegacyKeyFallback } from "./legacy-key-fallback";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
}

// The keys exactly as 0.2.8 wrote them.
const RELEASED_KEYS = [
  "@paseo:app-settings",
  "@paseo:changes-preferences",
  "@paseo:changes-ship-default:C:\\work\\repo",
  "@paseo:client-id-v1",
  "@paseo:create-agent-preferences",
  "@paseo:daemon-registry",
  "@paseo:daemon-registry:unreadable",
  "@paseo:expo-push-token:srv_1",
  "@paseo:external-protocols",
  "@paseo:keyboard-shortcut-overrides",
  "@paseo:legacy-favorites-to-agent-profiles:v1:srv_1",
  "@paseo:onboarding",
  "@paseo:pinned-upload-attachments:v1",
  "@paseo:plugin-device-settings:install/definition",
  "@paseo:plugin-execution-approval-bypass",
  "@paseo:plugin-execution-approvals",
  "@paseo:preferred-editor",
  '@paseo:preferred-editor:["srv_1","project"]',
  "@paseo:project-icon-cache",
  "@paseo:review-draft-store",
  "@paseo:settings",
  "@paseo:settings-migrations",
  "@paseo:sidebar-callout-dismissals",
  "@paseo:workspace-file-cache:v1",
  "@lyre:local-project-icons:v1",
  "@lyre:shared-app-icons:v1",
];
const current = (key: string) => key.replace(/^@(paseo|lyre):/, "@amble:");

describe("storage keys renamed in 0.2.9", () => {
  it.each(RELEASED_KEYS)("copies %s once and keeps the value 0.2.8 reads", async (former) => {
    const base = memory({ [former]: "saved by 0.2.8" });
    const storage = withLegacyKeyFallback(base);
    expect(previousStorageKeys(current(former))).toEqual([former]);
    expect(await storage.getItem(current(former))).toBe("saved by 0.2.8");
    expect(base.data.get(current(former))).toBe("saved by 0.2.8");
    expect(base.data.get(former)).toBe("saved by 0.2.8");
    await storage.setItem(current(former), "saved by 0.2.9");
    expect(await storage.getItem(current(former))).toBe("saved by 0.2.9");
    expect(base.data.get(former)).toBe("saved by 0.2.8");
  });

  it("still returns the saved value when the copy cannot be written, and keeps the old one", async () => {
    const base = memory({ "@paseo:daemon-registry": "hosts" });
    const storage = withLegacyKeyFallback({
      ...base,
      setItem: async () => {
        throw new Error("QUOTA");
      },
    });
    expect(await storage.getItem("@amble:daemon-registry")).toBe("hosts");
    expect(base.data.get("@paseo:daemon-registry")).toBe("hosts");
  });

  it("does not bring a removed value back", async () => {
    const base = memory({ "@paseo:plugin-execution-approvals": "approved" });
    const storage = withLegacyKeyFallback(base);
    await storage.removeItem("@amble:plugin-execution-approvals");
    expect(await storage.getItem("@amble:plugin-execution-approvals")).toBeNull();
    expect(base.data.size).toBe(0);
  });

  it("leaves keys that were first written as @amble: alone", () => {
    expect(previousStorageKeys("@amble:rating-prompt")).toEqual([]);
    expect(previousStorageKeys("@amble:held-message:srv_1")).toEqual([]);
  });

  // A file that opens the package directly would read an empty key after an upgrade.
  it("app sources reach device storage only through the wrapper", () => {
    const root = path.resolve(__dirname, "..");
    const direct = readdirSync(root, { recursive: true, encoding: "utf8" })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec|vscode|gen)\.tsx?$/.test(file))
      .filter((file) => !file.startsWith("storage/legacy-key"))
      .filter((file) =>
        /from "@react-native-async-storage\/async-storage"/.test(
          readFileSync(path.join(root, file), "utf8"),
        ),
      );
    expect(direct).toEqual([]);
  });
});
