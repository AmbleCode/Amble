import { afterEach, expect, test, vi } from "vitest";
import { areInAppSubscriptionsEnabled } from "./index";

const platform = vi.hoisted(() => ({ os: "ios" }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return platform.os;
    },
  },
}));
afterEach(() => vi.unstubAllEnvs());

test.each(["ios", "android", "web"])("subscriptions are enabled by default on %s", (os) => {
  platform.os = os;
  vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", undefined);
  expect(areInAppSubscriptionsEnabled()).toBe(true);
});

test.each(["ios", "android", "web"])("review suspension applies only to iOS, on %s", (os) => {
  platform.os = os;
  vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
  expect(areInAppSubscriptionsEnabled()).toBe(os !== "ios");
});
