/**
 * @vitest-environment jsdom
 */
// New chat must not offer two controls for one action: the screen's own Back and the place's Close.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { router, sharedNavigation } from "../kit/compat/expo-router/navigation";
import { ChatsPlace } from "./chats-place";

vi.mock("./screens", () => ({
  SHARED_SCREENS: { conversations: () => null, "new-conversation": () => null },
}));
vi.mock("../kit/compat/expo-router", async () => ({
  ...(await import("../kit/compat/expo-router/navigation")),
  ...(await import("../kit/compat/expo-router/screen")),
}));
vi.mock("../kit/strings", () => ({ useBotsStrings: () => ({ t: (text: string) => text }) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: React.ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/search-field", () => ({ SearchField: () => null }));
vi.mock("../kit/components/icon", () => ({ buttonGlyph: () => () => null }));
vi.mock("../kit/components/icon-button", () => ({ IconButton: () => null }));
vi.mock("../kit/components/screen", async () => ({
  ContentSizedScreen: (await import("react")).createContext(false),
}));
vi.mock("../kit/components/text", () => ({ Text: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let unmount = () => {};
afterEach(() => unmount());

function controls(view: "conversations" | "new-conversation", overChats = false) {
  const element = document.createElement("div");
  const root = createRoot(element);
  unmount = () => act(() => root.unmount());
  act(() => root.render(<ChatsPlace view={view} close={() => {}} overChats={overChats} />));
  return Array.from(element.querySelectorAll("button"), (button) => button.textContent);
}

describe("ChatsPlace header controls", () => {
  it("shows only Back on New chat when Back and Close would both leave it", () => {
    sharedNavigation.reset();
    router.push("/new-conversation");
    expect(controls("new-conversation")).toEqual(["Back"]);
  });

  it("keeps both when the Chats list is beneath, so Back and Close differ", () => {
    sharedNavigation.reset();
    router.push("/new-conversation");
    expect(controls("new-conversation", true)).toEqual(["Close", "Back"]);
  });

  it("keeps both when Back would return to another place", () => {
    sharedNavigation.reset();
    router.push("/routines");
    router.push("/new-conversation");
    expect(controls("new-conversation")).toEqual(["Close", "Back"]);
  });

  it("shows only Close on the Chats list, which has no Back", () => {
    sharedNavigation.reset();
    expect(controls("conversations")).toEqual(["Close"]);
  });
});
