import { beforeEach, expect, it, vi } from "vitest";
const fixture = vi.hoisted(() => ({ platform: "ios", native: null as unknown }));
const load = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return fixture.platform;
    },
  },
}));
vi.mock("expo-modules-core", () => ({ requireOptionalNativeModule: load }));
import { createAgeAssuranceBridge } from "./platform.native";

beforeEach(() => {
  fixture.platform = "ios";
  load.mockReset();
  load.mockReturnValue(null);
});

it("does not load Apple frameworks on Android", () => {
  fixture.platform = "android";
  expect(createAgeAssuranceBridge()).toBeNull();
  expect(load).not.toHaveBeenCalled();
});

it("a missing iOS module is an error rather than a region exemption", async () => {
  expect(await createAgeAssuranceBridge()!.checkAccess()).toEqual({ status: "unavailable" });
});

it("delegates authority and owns native listener disposal", async () => {
  const remove = vi.fn();
  const checkAccess = vi.fn(async () => ({ status: "not-required" }));
  const requestConsent = vi.fn(async () => ({ status: "pending" }));
  const addListener = vi.fn(() => ({ remove }));
  load.mockReturnValue({ checkAccess, requestConsent, addListener });
  const bridge = createAgeAssuranceBridge()!;
  expect(await bridge.checkAccess()).toEqual({ status: "not-required" });
  expect(await bridge.requestConsent()).toEqual({ status: "pending" });
  const changed = vi.fn();
  bridge.subscribe!(changed)();
  expect(addListener).toHaveBeenCalledWith("onAgeAssuranceChanged", changed);
  expect(remove).toHaveBeenCalledOnce();
});
