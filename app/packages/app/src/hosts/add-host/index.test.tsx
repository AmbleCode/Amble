/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// Ported from the retired components/add-host-flow.test.tsx. That file asserted that the
// Studio composition replaces the connection chooser; the default add-host flow no longer owns
// that redirect (the Studio Connect control and Library call studio.connect themselves,
// asserted in features/navigation/library/library-screen.test.tsx). What stays here is the other half:
// ordinary surfaces open the connection method chooser, and only that chooser.
const seen = vi.hoisted(() => ({
  visible: {} as Record<string, boolean>,
  props: {} as Record<string, Record<string, unknown>>,
  hosts: [] as unknown[],
  saved: [] as unknown[],
}));
function stub(name: string) {
  return (props: { visible?: boolean }) => {
    seen.visible[name] = props.visible === true;
    seen.props[name] = props;
    return null;
  };
}
vi.mock("./internal/add-host-method-modal", () => ({ AddHostMethodModal: stub("method") }));
vi.mock("./internal/add-host-modal", () => ({ AddHostModal: stub("direct") }));
vi.mock("./internal/add-remote-ssh-host-modal", () => ({ AddRemoteSshHostModal: stub("ssh") }));
vi.mock("./internal/pair-link-modal", () => ({ PairLinkModal: stub("link") }));
vi.mock("./internal/pair-code-modal", () => ({ PairCodeModal: stub("code") }));
vi.mock("./internal/nearby-search-modal", () => ({ NearbySearchModal: stub("nearby") }));
vi.mock("./internal/scan", () => ({ PairScanContent: () => null }));
vi.mock("@/components/adaptive-modal-sheet", () => ({ AdaptiveModalSheet: () => null }));
vi.mock("@/features/pairing/pair-device", () => ({ BrowserAccountComputers: () => null }));
vi.mock("@/features/conversations/workspace-share/intake", () => ({
  useOpenJoinedChat: () => () => {},
}));
vi.mock("@/features/conversations/workspace-share/add-computer/index", () => ({
  JoinSharedChatModal: stub("sharedChat"),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => seen.hosts }));
vi.mock("@/features/conversations/workspace-share/use-saved-chats", () => ({
  useSavedSharedChats: () => ({
    chats: seen.saved,
    loaded: true,
    reload: vi.fn(),
    remove: vi.fn(),
  }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
import { AddHostFlowHost, AddHostProvider, useAddHost } from "./index";

afterEach(() => {
  cleanup();
  seen.visible = {};
  seen.props = {};
  seen.hosts = [];
  seen.saved = [];
});

function Opener({ method }: { method?: "link" | "sharedChat" }) {
  const open = useAddHost({ method });
  return <button type="button" data-testid="open" onClick={open} />;
}
function mount(method?: "link" | "sharedChat") {
  return render(
    <AddHostProvider>
      <Opener method={method} />
      <AddHostFlowHost />
    </AddHostProvider>,
  );
}

it("renders no sheet until a surface asks to add a connection", () => {
  mount();
  expect(seen.visible).toEqual({});
});

it("ordinary surfaces open the connection method sheet and keep the others closed", () => {
  const view = mount();
  act(() => view.getByTestId("open").click());
  expect(seen.visible.method).toBe(true);
  expect(seen.visible.link).toBe(false);
  expect(seen.visible.direct).toBe(false);
  expect(seen.visible.ssh).toBe(false);
});

it("a surface that names a method skips the chooser", () => {
  const view = mount("link");
  act(() => view.getByTestId("open").click());
  expect(seen.visible.method).toBe(false);
  expect(seen.visible.link).toBe(true);
});

it("Join a shared chat opens its own dialog and keeps the others closed", () => {
  const view = mount("sharedChat");
  act(() => view.getByTestId("open").click());
  expect(seen.visible.sharedChat).toBe(true);
  expect(seen.visible.method).toBe(false);
  expect(seen.visible.link).toBe(false);
});

it("Cancel in the join dialog gives a pasted link back to the pairing box", () => {
  const view = mount("link");
  act(() => view.getByTestId("open").click());
  act(() => (seen.props.link.onSharedChatLink as (link: string) => void)("amble-share://pasted"));
  expect(seen.visible.sharedChat).toBe(true);
  expect(seen.props.sharedChat.initialLink).toBe("amble-share://pasted");
  act(() => (seen.props.sharedChat.onCancel as () => void)());
  expect(seen.visible.sharedChat).toBe(false);
  expect(seen.visible.link).toBe(true);
  expect(seen.props.link.initialUrl).toBe("amble-share://pasted");
});

it("Cancel in a join dialog opened without a pasted link returns to the chooser", () => {
  const view = mount("sharedChat");
  act(() => view.getByTestId("open").click());
  act(() => (seen.props.sharedChat.onCancel as () => void)());
  expect(seen.visible.method).toBe(true);
  expect(seen.visible.link).toBe(false);
});

// Rule SC-U1 (docs/shared-chat.md): "Join a shared chat" is offered once there is a computer or a
// saved shared chat; a brand-new person is not shown it.
it("offers no Join a shared chat choice to someone with no computers and no saved chats", () => {
  const view = mount();
  act(() => view.getByTestId("open").click());
  expect(seen.visible.method).toBe(true);
  expect(seen.props.method.onJoinSharedChat).toBeUndefined();
});

it("offers Join a shared chat once a computer is connected", () => {
  seen.hosts = [{ serverId: "s1" }];
  const view = mount();
  act(() => view.getByTestId("open").click());
  expect(typeof seen.props.method.onJoinSharedChat).toBe("function");
});

it("offers Join a shared chat to someone who already has a saved shared chat", () => {
  seen.saved = [{ shareId: "x" }];
  const view = mount();
  act(() => view.getByTestId("open").click());
  expect(typeof seen.props.method.onJoinSharedChat).toBe("function");
});
