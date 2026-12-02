/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { SubscriptionSection } from "./section.ios";

const mounted = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("./section.native", () => ({
  SubscriptionSection: (props: unknown) => {
    mounted(props);
    return <div>Native subscriptions</div>;
  },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  mounted.mockClear();
});

test("the normal iOS entry mounts the existing native subscription owner", () => {
  vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", undefined);
  const onSignIn = vi.fn();
  expect(
    render(<SubscriptionSection onSignIn={onSignIn} />).getByText("Native subscriptions"),
  ).toBeTruthy();
  expect(mounted).toHaveBeenCalledWith({ onSignIn });
});

test("the review build does not mount the native owner", () => {
  vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
  expect(render(<SubscriptionSection />).container.textContent).toBe("");
  expect(mounted).not.toHaveBeenCalled();
});
