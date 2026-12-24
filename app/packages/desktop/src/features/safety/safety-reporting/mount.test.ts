import { afterEach, expect, test, vi } from "vitest";
import { registerSafetyReportingIpc } from "./mount.js";
const f = vi.hoisted(() => ({ handle: vi.fn(), removeHandler: vi.fn(), send: vi.fn() }));
vi.mock("electron", () => ({ ipcMain: { handle: f.handle, removeHandler: f.removeHandler } }));
vi.mock("../../../integrations/supabase/index.js", () => ({
  createSafetyReportTransport: () => f.send,
}));
const policy = {
  version: "fixture",
  recipient: "Amble Safety Reviewer",
  contact: "support@lyrestudio.net",
  retentionDays: 30,
  backupNotice: "Fixture.",
};
const input = {
  action: "submit",
  requestId: "11111111-1111-4111-8111-111111111111",
  policyVersion: "fixture",
  scope: "application",
  reason: "other",
  excerpt: "Benign fixture",
  comment: "",
  contact: "",
  consent: true,
};
const receipt = {
  phase: "received",
  receiptId: input.requestId,
  receivedAt: "2030-01-01T00:00:00Z",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
function mount() {
  const authorize = vi.fn(async () => ({
    userId: "fixture",
    generation: 1,
    accessToken: "private",
  }));
  const client = registerSafetyReportingIpc({
    trusted: (event) => event === "trusted",
    current: () => ({ userId: "fixture", generation: 1 }),
    authorize,
    config: {
      projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
      publishableKey: "public-fixture",
    },
  });
  const handler = f.handle.mock.calls.at(-1)![1];
  return { client, authorize, handler };
}
test.each(["false", "TRUE", "invalid"])(
  "IPC flag %s denies before reading or sending",
  async (flag) => {
    vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", flag);
    const fxt = mount();
    try {
      await expect(fxt.handler("untrusted", input)).rejects.toThrow("AUTH_REQUIRED");
      await expect(
        fxt.handler("trusted", {
          get action() {
            throw new Error("must not read");
          },
        }),
      ).rejects.toThrow("SETUP_REQUIRED");
      await expect(fxt.handler("trusted", input)).rejects.toThrow("SETUP_REQUIRED");
      expect(fxt.authorize).not.toHaveBeenCalled();
      expect(f.send).not.toHaveBeenCalled();
    } finally {
      fxt.client.close();
    }
  },
);
test("enabled IPC submits through a fresh policy check, then disabling blocks a cached policy", async () => {
  vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", "true");
  f.send.mockImplementation(async (request) =>
    request.action === "policy" ? { phase: "policy", policy } : receipt,
  );
  const fxt = mount();
  try {
    await fxt.handler("trusted", { action: "policy" });
    expect(await fxt.handler("trusted", input)).toEqual(receipt);
    expect(f.send.mock.calls.map(([request]) => request.action)).toEqual([
      "policy",
      "policy",
      "submit",
    ]);
    vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", "false");
    await expect(fxt.handler("trusted", input)).rejects.toThrow("SETUP_REQUIRED");
    expect(f.send).toHaveBeenCalledTimes(3);
  } finally {
    fxt.client.close();
  }
  expect(f.removeHandler).toHaveBeenCalledWith("amble:safety-reporting:request");
});
