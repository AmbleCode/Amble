/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import HostedChatRoute from "./h/[serverId]/hosted-chat";

vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect">{href}</div>,
  useLocalSearchParams: () => ({}),
}));
vi.mock("@/features/providers/hosted/chat", () => ({ HostedChatScreen: () => null }));
vi.mock("@/navigation/host-route-context", () => ({ useHostRouteServerId: () => "host" }));

afterEach(cleanup);

it("sends a link without a Bot and chat to the start page instead of a blank one", () => {
  const view = render(<HostedChatRoute />);
  expect(view.getByTestId("redirect").textContent).toBe("/");
});
