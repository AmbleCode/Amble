/** @vitest-environment jsdom */
import React from "react";
import { DEVICE_PERMISSIONS } from "@getpaseo/protocol/remote-access";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccessManagement, type RunAccessAction, type TeamBanEntry } from "./access-management";
import type { TeamDrawerMember, TeamDrawerTeam } from "./team-drawer";

interface Drawer {
  team: TeamDrawerTeam | null;
  members: TeamDrawerMember[];
  bans: TeamBanEntry[];
  onClose(): void;
  onUnban(ban: TeamBanEntry): Promise<void>;
  onDelete(teamId: string): Promise<void>;
  onKick(teamId: string, deviceIds: string[]): Promise<void>;
}
const fixture = vi.hoisted(() => ({ drawer: null as Drawer | null }));
vi.mock("@/features/host-presence/host-wake", () => ({ isHostWakeEnabled: () => false }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("./team-drawer", () => ({
  TeamDrawer: (props: Drawer) => {
    fixture.drawer = props;
    return props.team ? (
      <div data-testid="drawer">
        <span>{props.team.label}</span>
        {props.members.map((member) => (
          <span key={member.id}>{member.label}</span>
        ))}
        {props.bans.map((ban) => (
          <span key={ban.publicKey}>{ban.label}</span>
        ))}
        <button type="button" onClick={props.onClose}>
          Close drawer
        </button>
      </div>
    ) : null;
  },
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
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
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    disabled?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
  }>) => (
    <button type="button" disabled={disabled} onClick={onPress} aria-label={accessibilityLabel}>
      {children}
    </button>
  ),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const member = (id: string): TeamDrawerMember => ({ id, label: `${id} member`, app: "App" });
const ban = (teamId: string): TeamBanEntry => ({
  teamId,
  scope: "team",
  publicKey: `${teamId}-key`,
  label: `${teamId} ban`,
});
function createProps() {
  const run = vi.fn<RunAccessAction>(async (action) =>
    action(
      (publish) => publish(),
      () => true,
    ),
  );
  return {
    entries: [],
    targets: [],
    busy: false,
    run,
    refresh: vi.fn(async () => {}),
    revoke: vi.fn(async () => {}),
    teams: ["A", "B"].map((id) => ({
      id,
      label: id,
      memberCount: 1,
      expiresAt: Date.now() + 60000,
      targets: [],
      invitationActive: true,
    })),
    loadTeamMembers: vi.fn(async (id: string) => [member(id)]),
    loadTeamBans: vi.fn(async (id: string) => [ban(id)]),
    unbanTeamBans: vi.fn(async (_input: { teamId?: string; publicKey: string }) => {}),
    deleteTeam: vi.fn(async (_id: string) => {}),
    kickTeamMembers: vi.fn(async (_id: string, _devices: string[]) => {}),
  };
}
function drawer(): Drawer {
  if (!fixture.drawer) throw new Error("Drawer not rendered");
  return fixture.drawer;
}
function open(view: ReturnType<typeof render>, id: string) {
  fireEvent.click(view.getByTestId(`pair-device-team-row-${id}`));
}
async function loaded(id: string) {
  await waitFor(() => expect(drawer().members).toEqual([member(id)]));
  await waitFor(() => expect(drawer().bans).toEqual([ban(id)]));
}
beforeEach(() => {
  fixture.drawer = null;
});
afterEach(cleanup);

it("retires A's deferred members after close and B selection", async () => {
  const input = createProps();
  const pending = deferred<TeamDrawerMember[]>();
  input.loadTeamMembers.mockImplementation(async (id) =>
    id === "A" ? pending.promise : [member(id)],
  );
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  fireEvent.click(view.getByText("Close drawer"));
  open(view, "B");
  await loaded("B");
  await act(async () => pending.resolve([member("A")]));
  expect(drawer().team?.id).toBe("B");
  expect(drawer().members).toEqual([member("B")]);
  expect(input.loadTeamBans).not.toHaveBeenCalledWith("A");
});

it("retires A's deferred bans and rejects stale A Unban beneath B", async () => {
  const input = createProps();
  const pending = deferred<TeamBanEntry[]>();
  input.loadTeamBans.mockImplementation(async (id) => (id === "A" ? pending.promise : [ban(id)]));
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await waitFor(() => expect(input.loadTeamBans).toHaveBeenCalledWith("A"));
  const oldUnban = drawer().onUnban;
  fireEvent.click(view.getByText("Close drawer"));
  open(view, "B");
  await loaded("B");
  await act(async () => pending.resolve([ban("A")]));
  expect(drawer().bans).toEqual([ban("B")]);
  await act(async () => oldUnban(ban("A")));
  await act(async () => drawer().onUnban(ban("A")));
  expect(input.unbanTeamBans).not.toHaveBeenCalled();
  await act(async () => drawer().onUnban(drawer().bans[0]));
  expect(input.unbanTeamBans).toHaveBeenCalledWith({ teamId: "B", publicKey: "B-key" });
});

it("retains explicit host-wide Unban for a currently loaded ban", async () => {
  const input = createProps();
  const hostBan: TeamBanEntry = { scope: "host", publicKey: "host-key", label: "Host ban" };
  input.loadTeamBans.mockResolvedValue([hostBan]);
  const view = render(<AccessManagement {...input} />);
  open(view, "B");
  await waitFor(() => expect(drawer().bans).toEqual([hostBan]));
  await act(async () => drawer().onUnban(hostBan));
  expect(input.unbanTeamBans).toHaveBeenCalledWith({ publicKey: "host-key" });
});

it("same-team reopen has a new lifetime even when the old request succeeds", async () => {
  const input = createProps();
  const pending = deferred<TeamDrawerMember[]>();
  input.loadTeamMembers.mockReturnValueOnce(pending.promise);
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  fireEvent.click(view.getByText("Close drawer"));
  open(view, "A");
  await loaded("A");
  await act(async () => pending.resolve([member("old-A")]));
  expect(drawer().members).toEqual([member("A")]);
});

it("replacing host loaders retires reads and actions from the old host", async () => {
  const input = createProps();
  const pending = deferred<TeamDrawerMember[]>();
  input.loadTeamMembers.mockReturnValueOnce(pending.promise);
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  const oldDelete = drawer().onDelete;
  const next = {
    ...input,
    loadTeamMembers: vi.fn(async () => [member("new-host")]),
    loadTeamBans: vi.fn(async () => [] as TeamBanEntry[]),
  };
  view.rerender(<AccessManagement {...next} />);
  await waitFor(() => expect(drawer().members).toEqual([member("new-host")]));
  await act(async () => pending.resolve([member("old-host")]));
  await act(async () => oldDelete("A"));
  expect(drawer().members).toEqual([member("new-host")]);
  expect(input.deleteTeam).not.toHaveBeenCalled();
});

it("unmount retires an action retained by a pending confirmation", async () => {
  const input = createProps();
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await loaded("A");
  const oldDelete = drawer().onDelete;
  view.unmount();
  await oldDelete("A");
  expect(input.deleteTeam).not.toHaveBeenCalled();
});

it("completion of deleting A does not close B or reload retired drawer state", async () => {
  const input = createProps();
  const pending = deferred<void>();
  input.deleteTeam.mockReturnValueOnce(pending.promise);
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await loaded("A");
  let deletion!: Promise<void>;
  act(() => {
    deletion = drawer().onDelete("A");
  });
  expect(input.deleteTeam).toHaveBeenCalledWith("A");
  fireEvent.click(view.getByText("Close drawer"));
  open(view, "B");
  await loaded("B");
  await act(async () => {
    pending.resolve();
    await deletion;
  });
  expect(drawer().team?.id).toBe("B");
  expect(drawer().members).toEqual([member("B")]);
  expect(input.refresh).not.toHaveBeenCalled();
});

it("already-sent Kick completes without refreshing a retired drawer", async () => {
  const input = createProps();
  const pending = deferred<void>();
  input.kickTeamMembers.mockReturnValueOnce(pending.promise);
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await loaded("A");
  let kicking!: Promise<void>;
  act(() => {
    kicking = drawer().onKick("A", ["A"]);
  });
  fireEvent.click(view.getByText("Close drawer"));
  open(view, "B");
  await loaded("B");
  await act(async () => {
    pending.resolve();
    await kicking;
  });
  expect(input.kickTeamMembers).toHaveBeenCalledOnce();
  expect(input.refresh).not.toHaveBeenCalled();
  expect(drawer().members).toEqual([member("B")]);
});

it("mutation reload supersedes an earlier ban read in the same opening", async () => {
  const input = createProps();
  const pending = deferred<TeamBanEntry[]>();
  input.loadTeamBans.mockReturnValueOnce(pending.promise);
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await waitFor(() => expect(input.loadTeamBans).toHaveBeenCalledOnce());
  await act(async () => drawer().onKick("A", ["A"]));
  await loaded("A");
  await act(async () => pending.resolve([ban("obsolete")]));
  expect(drawer().bans).toEqual([ban("A")]);
  expect(input.refresh).toHaveBeenCalledOnce();
});

it("host-owner retirement before dispatch prevents a queued mutation", async () => {
  const input = createProps();
  let queued: Parameters<RunAccessAction>[0] | undefined;
  input.run.mockImplementation(async (action) => {
    queued = action;
  });
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await loaded("A");
  await drawer().onDelete("A");
  if (!queued) throw new Error("Action was not queued");
  await queued(
    (publish) => publish(),
    () => false,
  );
  expect(input.deleteTeam).not.toHaveBeenCalled();
  expect(drawer().team?.id).toBe("A");
});

it("host-owner retirement fences a pending mutation reload", async () => {
  const input = createProps();
  let ownerCurrent = true;
  input.run.mockImplementation(async (action) =>
    action(
      (publish) => publish(),
      () => ownerCurrent,
    ),
  );
  const pending = deferred<TeamDrawerMember[]>();
  input.loadTeamMembers.mockResolvedValueOnce([member("A")]).mockReturnValueOnce(pending.promise);
  const view = render(<AccessManagement {...input} />);
  open(view, "A");
  await loaded("A");
  let kicking!: Promise<void>;
  act(() => {
    kicking = drawer().onKick("A", ["A"]);
  });
  await waitFor(() => expect(input.loadTeamMembers).toHaveBeenCalledTimes(2));
  ownerCurrent = false;
  await act(async () => {
    pending.resolve([member("retired")]);
    await kicking;
  });
  expect(drawer().members).toEqual([member("A")]);
  expect(input.loadTeamBans).toHaveBeenCalledOnce();
});

it("edits an owner device by permission group and saves exactly the chosen groups", async () => {
  const setPermissions = vi.fn(async () => ({}));
  const input = {
    ...createProps(),
    entries: [
      {
        kind: "owner" as const,
        id: "laptop",
        label: "MacBook",
        permissions: [...DEVICE_PERMISSIONS],
      },
    ],
    setPermissions,
  };
  const view = render(<AccessManagement {...input} />);
  expect(view.getByText("Full access")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Edit access for MacBook" }));
  expect(
    view.getByRole("checkbox", { name: "Automation & desktop" }).getAttribute("aria-checked"),
  ).toBe("true");
  fireEvent.click(view.getByRole("checkbox", { name: "Automation & desktop" }));
  fireEvent.click(view.getByRole("button", { name: "Save permissions" }));
  await waitFor(() =>
    expect(setPermissions).toHaveBeenCalledExactlyOnceWith({
      principalId: "laptop",
      permissions: DEVICE_PERMISSIONS.filter(
        (permission) => permission !== "automation.manage" && permission !== "desktop.use",
      ),
    }),
  );
  expect(input.refresh).toHaveBeenCalledOnce();
});

it("replaces selected owner grants with only the chosen permission groups", async () => {
  const entry = {
    kind: "owner" as const,
    id: "laptop",
    label: "MacBook",
    permissions: [...DEVICE_PERMISSIONS],
  };
  const invite = vi.fn(async () => "link");
  const input = { ...createProps(), entries: [entry], invite };
  const view = render(<AccessManagement {...input} />);
  fireEvent.click(view.getByRole("checkbox", { name: /MacBook/ }));
  fireEvent.click(view.getByRole("button", { name: "Change permissions" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Full Access" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Automation & desktop" }));
  fireEvent.click(view.getByRole("button", { name: "Revoke and create invitations" }));
  await waitFor(() =>
    expect(invite).toHaveBeenCalledExactlyOnceWith(entry, undefined, {
      permissions: DEVICE_PERMISSIONS.filter(
        (permission) => permission !== "automation.manage" && permission !== "desktop.use",
      ),
    }),
  );
  expect(input.revoke).toHaveBeenCalledExactlyOnceWith(entry);
});

it("keeps the selection count apart from the batch actions on a narrow row", () => {
  const input = {
    ...createProps(),
    entries: [{ kind: "owner" as const, id: "laptop", label: "MacBook" }],
    invite: vi.fn(async () => "link"),
  };
  const view = render(<AccessManagement {...input} />);

  const summary = view.getByTestId("pair-device-selection-summary");
  const actions = view.getByTestId("pair-device-selection-actions");
  expect(summary.textContent).toContain("Select all");
  expect(summary.textContent).toContain("0 selected");
  expect(actions.textContent).toContain("Change permissions");
  expect(actions.textContent).toContain("Revoke selected");
  expect(actions.textContent).not.toContain("Select all");
});
