/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import {
  RoutedChatServingContext,
  useRoutingSelectorState,
  type RoutedChatServing,
} from "./routing-health-badge";

Object.assign(globalThis, { React });
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => null }));
vi.mock("./routing-health-indicator", () => ({ RoutingHealthIndicator: () => null }));
vi.mock("./use-routing-health", () => ({
  useRoutingHealth: () => ({
    status: { kind: "running", entryId: "first" },
    entryName: "First",
    modelId: "sonnet",
    keyLabel: "Work",
    entries: [
      { id: "first", label: "Work" },
      { id: "second", label: "Home" },
    ],
  }),
}));

function label(chat: RoutedChatServing | null) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <RoutedChatServingContext.Provider value={chat}>{children}</RoutedChatServingContext.Provider>
  );
  return renderHook(() => useRoutingSelectorState("host", "amble-routing", "Priority"), { wrapper })
    .result.current.label;
}

test("a new chat names the next entry; a running chat names the one it is on", () => {
  expect(label(null)).toBe("sonnet - Work");
  expect(label({ entryId: "second", modelId: "gpt" })).toBe("gpt - Home");
});
