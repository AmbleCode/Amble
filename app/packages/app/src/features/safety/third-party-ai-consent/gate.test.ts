import { beforeEach, expect, test, vi } from "vitest";

const state = vi.hoisted(() => ({
  platform: "ios" as string,
  distribution: "direct" as "direct" | "mac-app-store-host",
  granted: [] as Array<"managed-voice">,
}));
vi.mock("@/features/host-presence/host-distribution", () => ({
  getDesktopDistribution: () => state.distribution,
}));

vi.mock("react-native", () => ({
  get Platform() {
    return { OS: state.platform };
  },
}));

vi.mock("./store", () => ({
  useThirdPartyAiConsent: {
    getState: () => ({ grantedProviderIds: state.granted }),
  },
}));

async function loadGate() {
  vi.resetModules();
  return import("./gate");
}

beforeEach(() => {
  state.platform = "ios";
  state.distribution = "direct";
  state.granted = [];
});

test("iOS: an ungranted provider is denied and the send-time assert throws", async () => {
  const gate = await loadGate();
  expect(gate.requiresThirdPartyAiConsent).toBe(true);
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(false);
  expect(() => gate.assertThirdPartyAiAllowed("managed-voice")).toThrow(
    "Sharing with Groq is off.",
  );
});

test("iOS: a grant allows, and revoking it denies the next share", async () => {
  state.granted = ["managed-voice"];
  const gate = await loadGate();
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(true);
  state.granted = [];
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(false);
  expect(() => gate.assertThirdPartyAiAllowed("managed-voice")).toThrow();
});

test("Android: an ungranted provider is denied and a grant allows it", async () => {
  state.platform = "android";
  const gate = await loadGate();
  expect(gate.requiresThirdPartyAiConsent).toBe(true);
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(false);
  expect(() => gate.assertThirdPartyAiAllowed("managed-voice")).toThrow(
    "Sharing with Groq is off.",
  );
  state.granted = ["managed-voice"];
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(true);
});

test("desktop and web: no opt-in is required and an empty grant does not block the share", async () => {
  state.platform = "web";
  const gate = await loadGate();
  expect(gate.requiresThirdPartyAiConsent).toBe(false);
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(true);
  expect(() => gate.assertThirdPartyAiAllowed("managed-voice")).not.toThrow();
});

test("store desktop denies known recipients until granted and rechecks revocation at send time", async () => {
  state.platform = "web";
  state.distribution = "mac-app-store-host";
  const gate = await loadGate();
  expect(gate.requiresThirdPartyAiConsent).toBe(true);
  expect(() => gate.assertThirdPartyAiAllowed("managed-voice")).toThrow(
    "Sharing with Groq is off.",
  );
  state.granted = ["managed-voice"];
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(true);
  state.granted = [];
  expect(gate.isThirdPartyAiAllowed("managed-voice")).toBe(false);
});
