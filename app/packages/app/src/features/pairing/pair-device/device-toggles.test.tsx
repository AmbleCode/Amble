/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { ConnectedDevicesView } from "@/devices";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { useAccessTemplates, VIEWER_PERMISSIONS } from "@/stores/access-templates-store";
import { toggleStates, toggleSummary, withToggle } from "./device-toggles";
import { RemotePairDeviceAccessSection } from "./remote-management";

// device-toggles.tsx (per-device toggle picker, ADR-0426) and access-template-picker.tsx
// (template apply/save/delete, used from access-editor.tsx) had no dedicated UI test
// (SHARING-MAP.md gap #6). This file covers both, plus the exported `withToggle` cascade
// logic directly. It follows the same jsdom + @testing-library/react harness as the other
// `.test.tsx` files in this directory (device-list.test.tsx, remote-app-access.test.tsx,
// viewer-app-menu.test.tsx), mounting the real `RemotePairDeviceAccessSection` so every
// assertion exercises the real component tree, not a hand-rolled stand-in.

describe("withToggle (device-toggles.tsx)", () => {
  it("turning on a toggle that needs another grants both, in canonical order", () => {
    expect(withToggle([], "chats.send", true)).toEqual(["chats.read", "chats.send"]);
    expect(withToggle(["files.read"], "files.write", true)).toEqual(["files.read", "files.write"]);
  });

  it("turning on a toggle that needs nothing else only adds itself", () => {
    expect(withToggle(["chats.read"], "terminal", true)).toEqual(["chats.read", "terminal"]);
  });

  it("turning off a toggle drops whatever required it", () => {
    expect(withToggle(["chats.read", "chats.send"], "chats.read", false)).toEqual([]);
    expect(withToggle(["files.read", "files.write"], "files.read", false)).toEqual([]);
  });

  it("turning off a toggle nothing depends on leaves the rest untouched", () => {
    expect(withToggle(["chats.read", "chats.send", "terminal"], "terminal", false)).toEqual([
      "chats.read",
      "chats.send",
    ]);
  });

  it("drops an unrecognized stored value before applying the change", () => {
    expect(withToggle(["bogus.future.toggle", "chats.read"], "terminal", true)).toEqual([
      "chats.read",
      "terminal",
    ]);
  });

  it("turning something off that was never on is a no-op", () => {
    expect(withToggle(["chats.read"], "terminal", false)).toEqual(["chats.read"]);
  });
});

describe("toggleStates and toggleSummary", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("lists every toggle with whether it is held, independent of stored order", () => {
    expect(toggleStates(["chats.read", "files.write"], i18n.t)).toEqual([
      { label: "See chats", raw: "chats.read", allowed: true },
      { label: "Send to chats", raw: "chats.send", allowed: false },
      { label: "See files", raw: "files.read", allowed: false },
      { label: "Change files", raw: "files.write", allowed: true },
      { label: "Terminals", raw: "terminal", allowed: false },
    ]);
  });

  it("summarizes held toggles by name, in the order they were stored", () => {
    expect(toggleSummary(["chats.read", "files.write"], i18n.t)).toBe("See chats, Change files");
  });

  it("falls back to an explicit empty summary when nothing is held", () => {
    expect(toggleSummary([], i18n.t)).toBe("Nothing this version knows about");
  });
});

const fixture = vi.hoisted(() => ({
  manage: vi.fn(),
  openExternalUrl: vi.fn(async () => {}),
  sessions: [] as object[],
  serverInfo: {
    permissions: ["access.manage", "daemon.manage", "permissions.manage"],
    features: {
      connectedClients: true,
      connectedHosts: false,
      deviceToggles: true,
      devicePermissions: true,
    },
  },
  client: null as object | null,
}));
// Switches jump to their end state, so no animation frame is left running after the test.
vi.mock("react-native-reanimated", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-reanimated")>()),
  withTiming: (value: unknown) => value,
  withSpring: (value: unknown) => value,
}));
vi.mock("./owner-host-manager", () => ({ managePairedOwnerHost: fixture.manage }));
vi.mock("@/features/pairing/client-identity/ui", () => ({ updateSavedPairings: async () => null }));
vi.mock("@/features/account-billing/account/session/index", () => ({
  getAccountSessionGeneration: () => 0,
  subscribeAccountSession: () => () => {},
}));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: fixture.openExternalUrl }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/features/remote-routes/remote-access/owner-invitation-qr", () => ({
  OwnerInvitationQr: () => null,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { pc: { serverInfo: fixture.serverInfo } } }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeSnapshot: () => ({ connectionStatus: "online" }),
  useHosts: () => [{ serverId: "pc", label: "Test PC" }],
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  SHEET_HORIZONTAL_PADDING_SCALE: 6,
  AdaptiveModalSheet: ({
    visible,
    children,
    footer,
  }: React.PropsWithChildren<{ visible: boolean; footer?: React.ReactNode }>) =>
    visible ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
}));
// The real menu engine opens through a bottom sheet or a floating surface depending on form
// factor; neither matters for what a template does once pressed. Stub it flat, like
// remote-app-access.test.tsx and viewer-app-menu.test.tsx already do for this module.
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuTrigger: ({
    children,
    accessibilityLabel,
    disabled,
  }: React.PropsWithChildren<{ accessibilityLabel?: string; disabled?: boolean }>) => (
    <button type="button" aria-label={accessibilityLabel} disabled={disabled}>
      {children}
    </button>
  ),
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({
    children,
    onSelect,
    disabled,
    description,
  }: React.PropsWithChildren<{
    onSelect?: () => void;
    disabled?: boolean;
    description?: string;
  }>) => (
    <>
      <button type="button" onClick={onSelect} disabled={disabled}>
        {children}
      </button>
      {description ? <span>{description}</span> : null}
    </>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: ({
    accessibilityLabel,
    placeholder,
    onChangeText,
    initialValue,
  }: {
    accessibilityLabel?: string;
    placeholder?: string;
    onChangeText?: (value: string) => void;
    initialValue?: string;
  }) => (
    <input
      aria-label={accessibilityLabel}
      placeholder={placeholder}
      defaultValue={initialValue}
      onChange={(event) => onChangeText?.(event.target.value)}
    />
  ),
}));

const heldIpad = ["daemon.read", "workspace.read", "workspace.write"];

function principals(toggles: string[] = ["chats.read"]) {
  return [
    { id: "ipad", label: "Test iPad", permissions: [...heldIpad] },
    { id: "pixel", label: "Test Pixel", permissions: ["workspace.read"], toggles },
  ];
}

function mockPrincipals(list: unknown[]) {
  fixture.manage
    .mockReset()
    .mockImplementation(async ({ action }: { action: string }) =>
      action === "list"
        ? { action: "list", serverId: "pc", principals: list, users: [] }
        : { action, ok: true },
    );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("React", React);
  useAccessTemplates.setState({ templates: [] });
  fixture.sessions = [];
  fixture.client = {
    observeConnectedClients: () => ({
      ready: Promise.resolve({ sessions: fixture.sessions }),
      subscribe: () => () => {},
      release: async () => {},
    }),
  };
  mockPrincipals(principals());
});
afterEach(cleanup);

function renderPage() {
  return render(
    <ConnectedDevicesView serverId="pc">
      <RemotePairDeviceAccessSection serverId="pc" />
    </ConnectedDevicesView>,
  );
}

/** Expands the collapsible row so its contents (facts, access grid, actions) mount. */
async function openRow(view: ReturnType<typeof renderPage>, id: string) {
  await view.findByTestId(`access-row-owner:${id}`);
  fireEvent.click(
    within(view.getByTestId(`access-row-owner:${id}-toggle`)).getAllByRole("button")[0]!,
  );
}

async function openPixelToggles(toggles: string[]) {
  mockPrincipals(principals(toggles));
  const view = renderPage();
  await openRow(view, "pixel");
  fireEvent.click(view.getByRole("button", { name: "Edit Test Pixel" }));
  return view;
}

describe("editing a limited device's toggles (device-toggles.tsx)", () => {
  it("turning on a toggle that needs another grants both and saves them together", async () => {
    const view = await openPixelToggles(["chats.read"]);
    expect(view.getByRole("switch", { name: "Send to chats" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    fireEvent.click(view.getByRole("switch", { name: "Send to chats" }));
    expect(view.getByRole("switch", { name: "See chats" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-toggles",
        principalId: "pixel",
        toggles: ["chats.read", "chats.send"],
      }),
    );
  });

  it("turning off a toggle drops what depended on it and disables Save on an empty set", async () => {
    const view = await openPixelToggles(["chats.read", "chats.send"]);
    fireEvent.click(view.getByRole("switch", { name: "See chats" }));
    expect(view.getByRole("switch", { name: "Send to chats" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(view.getByRole("switch", { name: "See chats" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect((view.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(fixture.manage).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "set-toggles" }),
    );
  });

  it.each([{ toggle: "Send to chats" }, { toggle: "Change files" }, { toggle: "Terminals" }])(
    "warns that turning on $toggle gives full control of the computer",
    async ({ toggle }) => {
      const view = await openPixelToggles(["chats.read", "files.read"]);
      expect(view.queryByRole("alert")).toBeNull();
      fireEvent.click(view.getByRole("switch", { name: toggle }));
      const alert = view.getByRole("alert");
      expect(alert.textContent).toContain("Full control of this computer");
      expect(alert.textContent).toContain(toggle);
    },
  );

  it("never shows the full-control warning for toggles that stay read-only", async () => {
    const view = await openPixelToggles([]);
    fireEvent.click(view.getByRole("switch", { name: "See chats" }));
    fireEvent.click(view.getByRole("switch", { name: "See files" }));
    expect(view.queryByRole("alert")).toBeNull();
  });

  it("drops a toggle name this build does not know before it ever reaches Save", async () => {
    const view = await openPixelToggles(["chats.read", "legacy.unknown.toggle"]);
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-toggles",
        principalId: "pixel",
        toggles: ["chats.read"],
      }),
    );
  });

  it("always offers all five toggles, regardless of what the device currently holds", async () => {
    const view = await openPixelToggles([]);
    const picker = view.getByTestId("device-toggle-picker");
    for (const label of ["See chats", "Send to chats", "See files", "Change files", "Terminals"]) {
      expect(within(picker).getByRole("switch", { name: label })).toBeTruthy();
    }
    // No toggle held yet: Save starts disabled rather than sending an empty set.
    expect((view.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("keeps the sheet open and shows the failure when the computer refuses the change", async () => {
    const view = await openPixelToggles(["chats.read"]);
    fireEvent.click(view.getByRole("switch", { name: "See files" }));
    fixture.manage.mockRejectedValue(new Error("OWNER_ACCOUNT_DENIED"));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await view.findByRole("alert");
    expect(view.getByRole("button", { name: "Save changes" })).toBeTruthy();
    expect(view.getByRole("switch", { name: "See files" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });
});

describe("access templates (access-template-picker.tsx + access-editor.tsx)", () => {
  async function openIpadEditor() {
    const view = renderPage();
    await openRow(view, "ipad");
    fireEvent.click(view.getByRole("button", { name: "Edit access: Test iPad" }));
    return view;
  }

  it("applies the built-in Viewer template to the draft and saves exactly its permissions", async () => {
    const view = await openIpadEditor();
    expect(view.getByRole("checkbox", { name: "Change files" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(view.getByRole("button", { name: "Viewer" }));
    expect(view.getByRole("checkbox", { name: "Change files" }).getAttribute("aria-checked")).toBe(
      "false",
    );
    expect(view.getByRole("checkbox", { name: "See settings" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: [...VIEWER_PERMISSIONS],
      }),
    );
  });

  it("applies the built-in Full access template with every permission this host grants", async () => {
    const view = await openIpadEditor();
    fireEvent.click(view.getByRole("button", { name: "Full access" }));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: [...FULL_ACCESS_PERMISSIONS],
      }),
    );
  });

  it("opens editing and applies a template directly from the closed row", async () => {
    const view = renderPage();
    await openRow(view, "ipad");
    expect(view.queryByRole("button", { name: "Save changes" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Viewer" }));
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: [...VIEWER_PERMISSIONS],
      }),
    );
  });

  it("saves the current draft under a new name and shows it as the active template", async () => {
    const view = await openIpadEditor();
    fireEvent.click(view.getByRole("checkbox", { name: "Publish apps" }));
    fireEvent.click(view.getByRole("button", { name: "Save current as template…" }));
    fireEvent.change(view.getByPlaceholderText("Template name"), {
      target: { value: "Sharing reviewers" },
    });
    fireEvent.click(view.getByRole("button", { name: "Save template" }));

    expect(useAccessTemplates.getState().templates).toEqual([
      expect.objectContaining({
        name: "Sharing reviewers",
        permissions: ["daemon.read", "workspace.read", "workspace.write", "publish.manage"],
      }),
    ]);
    expect(view.getByRole("button", { name: "Template: Sharing reviewers" })).toBeTruthy();
  });

  it("deletes a saved template that is not applied, without touching the device's own draft", async () => {
    useAccessTemplates.getState().add({ name: "Spare", permissions: ["daemon.read"] });
    const view = await openIpadEditor();
    expect(view.getByRole("button", { name: "Spare" })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Delete Spare" }));
    expect(useAccessTemplates.getState().templates).toHaveLength(0);
    expect(view.queryByRole("button", { name: "Spare" })).toBeNull();
    // The held permissions were never touched by saving or deleting a template.
    expect(view.getByRole("checkbox", { name: "Change files" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("deleting the applied template reverts the label to Custom without changing the draft", async () => {
    useAccessTemplates.getState().add({ name: "Exact match", permissions: [...heldIpad] });
    const view = await openIpadEditor();
    expect(view.getByRole("button", { name: "Template: Exact match" })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "Delete Exact match" }));
    expect(view.getByRole("button", { name: "Template: Custom" })).toBeTruthy();
    expect(view.getByRole("checkbox", { name: "Change files" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(view.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(fixture.manage).toHaveBeenCalledWith({
        serverId: "pc",
        action: "set-permissions",
        principalId: "ipad",
        permissions: heldIpad,
      }),
    );
  });
});
